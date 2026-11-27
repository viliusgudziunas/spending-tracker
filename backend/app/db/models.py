from __future__ import annotations

import enum
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, Final, override

import sqlalchemy as sa
from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def naive_utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


CURRENT_REPORT_SCHEMA_VERSION: Final[int] = 2


class Report(Base):
    __tablename__ = "report"
    __table_args__ = (sa.UniqueConstraint("month", name="report_month_key"),)

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False)
    month: Mapped[str | None] = mapped_column(String, nullable=True)
    schema_version: Mapped[int] = mapped_column(Integer, default=CURRENT_REPORT_SCHEMA_VERSION, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=naive_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=naive_utcnow, onupdate=naive_utcnow, nullable=False)

    data: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)

    transactions: Mapped[list[Transaction]] = relationship(
        "Transaction",
        back_populates="report",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @override
    def __repr__(self) -> str:
        return f"Report({self.name=})"


class TransactionSource(enum.StrEnum):
    generated = enum.auto()
    override = enum.auto()


CURRENT_TRANSACTION_SCHEMA_VERSION: Final[int] = 2


class Transaction(Base):
    __tablename__ = "transaction"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    description: Mapped[str] = mapped_column(String, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    fee: Mapped[float] = mapped_column(Float, nullable=False)
    started_date: Mapped[str] = mapped_column(DateTime, nullable=False)
    completed_date: Mapped[str] = mapped_column(DateTime, nullable=False)
    schema_version: Mapped[int] = mapped_column(Integer, default=CURRENT_TRANSACTION_SCHEMA_VERSION, nullable=False)
    type: Mapped[str | None] = mapped_column(String, nullable=True)
    product: Mapped[str | None] = mapped_column(String, nullable=True)
    currency: Mapped[str | None] = mapped_column(String, nullable=True)
    state: Mapped[str | None] = mapped_column(String, nullable=True)
    balance: Mapped[float | None] = mapped_column(Float, nullable=True)

    raw_data: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)

    source: Mapped[TransactionSource] = mapped_column(Enum(TransactionSource), default=TransactionSource.generated)

    report_id: Mapped[uuid.UUID] = mapped_column(
        sa.UUID(),
        ForeignKey("report.id", name="transaction_report_id_fkey", ondelete="CASCADE"),
        nullable=False,
    )
    report: Mapped[Report] = relationship(back_populates="transactions")

    @override
    def __repr__(self) -> str:
        return (
            "Transaction("
            f"{self.description=}, {self.amount=}, {self.fee=}, {self.started_date=}, {self.completed_date=}"
            ")"
        )


class Category(Base):
    __tablename__ = "category"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    filters: Mapped[list[Filter]] = relationship(
        "Filter",
        back_populates="category",
        order_by="Filter.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @override
    def __repr__(self) -> str:
        return f"Category({self.name=})"


class PlanSection(Base):
    __tablename__ = "plan_section"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    is_income: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa.false(), nullable=False)

    lines: Mapped[list[PlanLine]] = relationship(
        back_populates="section",
        order_by="PlanLine.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @override
    def __repr__(self) -> str:
        return f"PlanSection({self.name=})"


class PlanLine(Base):
    __tablename__ = "plan_line"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    fixed_amount: Mapped[Decimal | None] = mapped_column(sa.Numeric(12, 2), nullable=True)
    section_id: Mapped[uuid.UUID] = mapped_column(
        sa.UUID(), ForeignKey("plan_section.id", ondelete="CASCADE"), nullable=False, index=True
    )
    section: Mapped[PlanSection] = relationship(back_populates="lines")

    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    @property
    def is_archived(self) -> bool:
        return self.archived_at is not None


class PlanMonthLock(Base):
    __tablename__ = "plan_month_lock"

    month: Mapped[str] = mapped_column(String, primary_key=True)


class PlanValue(Base):
    __tablename__ = "plan_value"
    __table_args__ = (sa.UniqueConstraint("line_id", "month", name="uq_plan_value_line_id_month"),)

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    line_id: Mapped[uuid.UUID] = mapped_column(
        sa.UUID(), ForeignKey("plan_line.id", ondelete="CASCADE"), nullable=False
    )
    month: Mapped[str] = mapped_column(String, nullable=False)
    amount: Mapped[Decimal] = mapped_column(sa.Numeric(12, 2), nullable=False)


class Filter(Base):
    __tablename__ = "filter"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    category_id: Mapped[uuid.UUID] = mapped_column(
        sa.UUID(),
        ForeignKey("category.id", name="filter_category_id_fkey", ondelete="CASCADE"),
        nullable=False,
    )
    category: Mapped[Category] = relationship(back_populates="filters")

    rule_groups: Mapped[list[RuleGroup]] = relationship(
        "RuleGroup",
        back_populates="filter",
        cascade="all, delete-orphan",
    )

    @override
    def __repr__(self) -> str:
        return f"Filter({self.name=})"


class RuleGroupOperator(enum.StrEnum):
    AND = "AND"
    OR = "OR"


class RuleGroup(Base):
    __tablename__ = "rule_group"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    operator: Mapped[RuleGroupOperator] = mapped_column(Enum(RuleGroupOperator), nullable=False)

    filter_id: Mapped[uuid.UUID] = mapped_column(
        sa.UUID(),
        ForeignKey("filter.id", name="rule_group_filter_id_fkey", ondelete="CASCADE"),
        nullable=False,
    )
    filter: Mapped[Filter] = relationship(back_populates="rule_groups")

    rules: Mapped[list[Rule]] = relationship("Rule", back_populates="group", cascade="all, delete-orphan")

    @override
    def __repr__(self) -> str:
        return f"RuleGroup({self.operator=!s})"


class RuleType(enum.StrEnum):
    DESCRIPTION = "DESCRIPTION"
    AMOUNT = "AMOUNT"
    PRODUCT = "PRODUCT"


class RuleOperator(enum.StrEnum):
    EQUAL = "EQUAL"
    NOT_EQUAL = "NOT_EQUAL"
    GREATER_THAN = "GREATER_THAN"
    LESS_THAN = "LESS_THAN"
    GREATER_THAN_EQUAL = "GREATER_THAN_EQUAL"
    LESS_THAN_EQUAL = "LESS_THAN_EQUAL"


class Rule(Base):
    __tablename__ = "rule"

    id: Mapped[uuid.UUID] = mapped_column(sa.UUID(), primary_key=True, default=uuid.uuid4)
    type: Mapped[RuleType] = mapped_column(Enum(RuleType), nullable=False)
    operator: Mapped[RuleOperator] = mapped_column(Enum(RuleOperator), nullable=False)
    value: Mapped[str] = mapped_column(String, nullable=False)

    group_id: Mapped[uuid.UUID] = mapped_column(
        sa.UUID(),
        ForeignKey("rule_group.id", name="rule_group_id_fkey", ondelete="CASCADE"),
        nullable=False,
    )
    group: Mapped[RuleGroup] = relationship(back_populates="rules")

    @override
    def __repr__(self) -> str:
        return f"Rule({self.type=!s}, {self.operator=!s}, {self.value=})"
