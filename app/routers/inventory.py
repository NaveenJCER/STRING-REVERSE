from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.core.database import get_session
from app.models import BloodGroup, BloodInventory, RoleEnum
from .auth import require_role

router = APIRouter(prefix="/inventory", tags=["inventory"])


class InventoryCreate(BaseModel):
    blood_group: BloodGroup
    quantity_ml: int
    location: str = "main"


class InventoryAdjust(BaseModel):
    delta_ml: int


class InventoryRead(BaseModel):
    id: int
    blood_group: BloodGroup
    quantity_ml: int
    location: str

    class Config:
        from_attributes = True


@router.get("/", response_model=List[InventoryRead])
def list_inventory(
    session: Session = Depends(get_session), blood_group: Optional[BloodGroup] = None, location: Optional[str] = None
):
    query = select(BloodInventory)
    if blood_group:
        query = query.where(BloodInventory.blood_group == blood_group)
    if location:
        query = query.where(BloodInventory.location == location)
    items = session.exec(query).all()
    return items


@router.post("/", response_model=InventoryRead, dependencies=[Depends(require_role(RoleEnum.admin))])
def create_or_add_inventory(payload: InventoryCreate, session: Session = Depends(get_session)):
    existing = session.exec(
        select(BloodInventory).where(
            BloodInventory.blood_group == payload.blood_group, BloodInventory.location == payload.location
        )
    ).first()
    if existing:
        existing.quantity_ml += payload.quantity_ml
        existing.updated_at = datetime.utcnow()
        session.add(existing)
        session.commit()
        session.refresh(existing)
        return existing

    item = BloodInventory(
        blood_group=payload.blood_group, quantity_ml=payload.quantity_ml, location=payload.location
    )
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.patch("/{inventory_id}/adjust", response_model=InventoryRead, dependencies=[Depends(require_role(RoleEnum.admin))])
def adjust_inventory(inventory_id: int, payload: InventoryAdjust, session: Session = Depends(get_session)):
    item = session.get(BloodInventory, inventory_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")

    new_qty = item.quantity_ml + payload.delta_ml
    if new_qty < 0:
        raise HTTPException(status_code=400, detail="Insufficient inventory")

    item.quantity_ml = new_qty
    item.updated_at = datetime.utcnow()
    session.add(item)
    session.commit()
    session.refresh(item)
    return item
