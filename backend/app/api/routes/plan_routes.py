import uuid
from collections.abc import Sequence
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.api.schemas.month_schemas import MonthKey, parse_month_range
from app.api.schemas.plan_schemas import (
    CreatePlanLineInput,
    CreatePlanSectionInput,
    PlanGridResponse,
    PlanLineResponse,
    PlanSectionResponse,
    SetPlanValueInput,
    UpdatePlanLineInput,
    UpdatePlanSectionInput,
)
from app.db.models import PlanLine, PlanSection
from app.repositories.exceptions import (
    ArchivedPlanLineDefaultError,
    InvalidPlanLinePositionError,
    InvalidPlanSectionPositionError,
    PlanLineNotFoundError,
    PlanSectionNotFoundError,
)
from app.services import plan_service

router = APIRouter(prefix="/plan")


@router.get("", response_model=PlanGridResponse, status_code=status.HTTP_200_OK)
def get_plan_grid(
    first_month: Annotated[str, Query(alias="from")],
    last_month: Annotated[str, Query(alias="to")],
    db: Annotated[Session, Depends(get_db)],
) -> PlanGridResponse:
    try:
        months = parse_month_range(first_month, last_month)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return plan_service.get_plan_grid(db=db, months=months)


@router.put("/months/{month}/lock", status_code=status.HTTP_204_NO_CONTENT)
def lock_plan_month(month: MonthKey, db: Annotated[Session, Depends(get_db)]) -> None:
    plan_service.lock_plan_month(db=db, month=month)


@router.get("/sections", response_model=list[PlanSectionResponse], status_code=status.HTTP_200_OK)
def get_plan_sections(db: Annotated[Session, Depends(get_db)]) -> Sequence[PlanSection]:
    return plan_service.get_plan_sections(db=db)


@router.post("/sections", response_model=PlanSectionResponse, status_code=status.HTTP_201_CREATED)
def create_plan_section(
    form_data: CreatePlanSectionInput,
    db: Annotated[Session, Depends(get_db)],
) -> PlanSection:
    return plan_service.create_plan_section(db=db, name=form_data.name, is_income=form_data.is_income)


@router.post("/sections/{section_id}/lines", response_model=PlanLineResponse, status_code=status.HTTP_201_CREATED)
def create_plan_line(
    section_id: uuid.UUID,
    form_data: CreatePlanLineInput,
    db: Annotated[Session, Depends(get_db)],
) -> PlanLine:
    try:
        return plan_service.create_plan_line(db=db, section_id=section_id, name=form_data.name)
    except PlanSectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan section not found") from exc


@router.patch("/lines/{line_id}", response_model=PlanLineResponse, status_code=status.HTTP_200_OK)
def update_plan_line(
    line_id: uuid.UUID,
    form_data: UpdatePlanLineInput,
    db: Annotated[Session, Depends(get_db)],
) -> PlanLine:
    try:
        return plan_service.update_plan_line(db=db, line_id=line_id, updates=form_data.to_updates())
    except PlanLineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan line not found") from exc
    except InvalidPlanLinePositionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid plan line position") from exc
    except ArchivedPlanLineDefaultError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Archived rows cannot have a recurring default"
        ) from exc


@router.put("/lines/{line_id}/archive", status_code=status.HTTP_204_NO_CONTENT)
def archive_plan_line(line_id: uuid.UUID, db: Annotated[Session, Depends(get_db)]) -> None:
    try:
        plan_service.archive_plan_line(db=db, line_id=line_id)
    except PlanLineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan line not found") from exc


@router.delete("/lines/{line_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan_line(line_id: uuid.UUID, db: Annotated[Session, Depends(get_db)]) -> None:
    try:
        plan_service.delete_plan_line(db=db, line_id=line_id)
    except PlanLineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan line not found") from exc


@router.put("/lines/{line_id}/values/{month}", status_code=status.HTTP_204_NO_CONTENT)
def set_plan_value(
    line_id: uuid.UUID,
    month: MonthKey,
    form_data: SetPlanValueInput,
    db: Annotated[Session, Depends(get_db)],
) -> None:
    try:
        plan_service.set_plan_value(db=db, line_id=line_id, month=month, amount=Decimal(form_data.amount))
    except PlanLineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan line not found") from exc


@router.delete("/lines/{line_id}/values/{month}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan_value(
    line_id: uuid.UUID,
    month: MonthKey,
    db: Annotated[Session, Depends(get_db)],
) -> None:
    try:
        plan_service.revert_plan_value(db=db, line_id=line_id, month=month)
    except PlanLineNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan line not found") from exc


@router.patch(
    "/sections/{section_id}",
    response_model=PlanSectionResponse,
    status_code=status.HTTP_200_OK,
)
def update_plan_section(
    section_id: uuid.UUID,
    form_data: UpdatePlanSectionInput,
    db: Annotated[Session, Depends(get_db)],
) -> PlanSection:
    try:
        return plan_service.update_plan_section(
            db=db,
            section_id=section_id,
            name=form_data.name,
            position=form_data.position,
            is_income=form_data.is_income,
        )
    except PlanSectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan section not found") from exc
    except InvalidPlanSectionPositionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid plan section position") from exc


@router.delete("/sections/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan_section(section_id: uuid.UUID, db: Annotated[Session, Depends(get_db)]) -> None:
    try:
        plan_service.delete_plan_section(db=db, section_id=section_id)
    except PlanSectionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan section not found") from exc
