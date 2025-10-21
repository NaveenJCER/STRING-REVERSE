from datetime import datetime
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.core.database import get_session
from app.models import BloodGroup, BloodInventory, Donation, DonationStatus, RoleEnum
from .auth import require_role

router = APIRouter(prefix="/donations", tags=["donations"])


class DonationCreate(BaseModel):
    donor_name: str
    contact: Optional[str] = None
    blood_group: BloodGroup
    quantity_ml: int
    location: str = "main"


class DonationRead(BaseModel):
    id: int
    donor_name: str
    contact: Optional[str]
    blood_group: BloodGroup
    quantity_ml: int
    location: str
    status: DonationStatus

    class Config:
        from_attributes = True


@router.post("/", response_model=DonationRead)
def create_donation(payload: DonationCreate, session: Session = Depends(get_session)):
    donation = Donation(
        donor_name=payload.donor_name,
        contact=payload.contact,
        blood_group=payload.blood_group,
        quantity_ml=payload.quantity_ml,
        location=payload.location,
    )
    session.add(donation)
    session.commit()
    session.refresh(donation)
    return donation


@router.get("/", response_model=List[DonationRead], dependencies=[Depends(require_role(RoleEnum.admin))])
def list_donations(
    session: Session = Depends(get_session), status_filter: Optional[DonationStatus] = None, location: Optional[str] = None
):
    query = select(Donation)
    if status_filter:
        query = query.where(Donation.status == status_filter)
    if location:
        query = query.where(Donation.location == location)
    return session.exec(query).all()


class DonationReview(BaseModel):
    decision: Literal["approve", "reject"]


@router.post("/{donation_id}/review", response_model=DonationRead, dependencies=[Depends(require_role(RoleEnum.admin))])
def review_donation(donation_id: int, payload: DonationReview, session: Session = Depends(get_session)):
    donation = session.get(Donation, donation_id)
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")
    if donation.status != DonationStatus.pending:
        raise HTTPException(status_code=400, detail="Donation already reviewed")

    if payload.decision == "approve":
        donation.status = DonationStatus.approved
        # Upsert inventory
        inventory = session.exec(
            select(BloodInventory).where(
                BloodInventory.blood_group == donation.blood_group, BloodInventory.location == donation.location
            )
        ).first()
        if not inventory:
            inventory = BloodInventory(
                blood_group=donation.blood_group, quantity_ml=0, location=donation.location
            )
        inventory.quantity_ml += donation.quantity_ml
        inventory.updated_at = datetime.utcnow()
        session.add(inventory)
    else:
        donation.status = DonationStatus.rejected

    session.add(donation)
    session.commit()
    session.refresh(donation)
    return donation
