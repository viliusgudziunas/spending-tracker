from typing import TYPE_CHECKING

from sqlalchemy import delete, func, literal, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from app.db.models import PlanLine, PlanMonthLock, PlanValue

if TYPE_CHECKING:
    import uuid
    from collections.abc import Sequence
    from decimal import Decimal

    from sqlalchemy.orm import Session


def get_plan_values(*, db: Session, months: list[str]) -> Sequence[PlanValue]:
    return db.scalars(select(PlanValue).where(PlanValue.month.in_(months))).all()


def get_locked_plan_months(*, db: Session, months: list[str]) -> set[str]:
    query = select(PlanMonthLock.month).where(PlanMonthLock.month.in_(months))
    return set(db.scalars(query))


def upsert_plan_value(*, db: Session, line_id: uuid.UUID, month: str, amount: Decimal) -> None:
    statement = (
        insert(PlanValue)
        .values(line_id=line_id, month=month, amount=amount)
        .on_conflict_do_update(index_elements=[PlanValue.line_id, PlanValue.month], set_={"amount": amount})
    )
    try:
        db.execute(statement)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise


def delete_plan_value(*, db: Session, line_id: uuid.UUID, month: str) -> None:
    try:
        db.execute(delete(PlanValue).where(PlanValue.line_id == line_id, PlanValue.month == month))
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise


def lock_plan_month(*, db: Session, month: str) -> None:
    try:
        insert_month_lock = (
            insert(PlanMonthLock)
            .values(month=month)
            .on_conflict_do_nothing(index_elements=[PlanMonthLock.month])
            .returning(PlanMonthLock.month)
        )
        if db.scalar(insert_month_lock) is not None:
            defaults = select(
                func.gen_random_uuid(),
                PlanLine.id,
                literal(month),
                PlanLine.fixed_amount,
            ).where(PlanLine.fixed_amount.is_not(None))
            db.execute(
                insert(PlanValue)
                .from_select(["id", "line_id", "month", "amount"], defaults)
                .on_conflict_do_nothing(index_elements=[PlanValue.line_id, PlanValue.month])
            )
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise
