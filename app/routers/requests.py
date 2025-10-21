from datetime import datetime
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.core.database import get_session
from app.models import BloodGroup, BloodInventory, BloodRequest, RequestStatus, RoleEnum
from .auth import require_role

router = APIRouter(prefix="/requests", tags=["requests"])


class RequestCreate(BaseModel):
    requester_name: str
    hospital_name: Optional[str] = None
    blood_group: BloodGroup
    quantity_ml: int
    fulfillment_location: str = "main"


class RequestRead(BaseModel):
    id: int
    requester_name: str
    hospital_name: Optional[str]
    blood_group: BloodGroup
    quantity_ml: int
    status: RequestStatus
    fulfillment_location: Optional[str]

    class Config:
        from_attributes = True


@router.post("/", response_model=RequestRead)
def create_request(payload: RequestCreate, session: Session = Depends(get_session)):
    req = BloodRequest(
        requester_name=payload.requester_name,
        hospital_name=payload.hospital_name,
        blood_group=payload.blood_group,
        quantity_ml=payload.quantity_ml,
        fulfillment_location=payload.fulfillment_location,
    )
    session.add(req)
    session.commit()
    session.refresh(req)
    return req


@router.get("/", response_model=List[RequestRead], dependencies=[Depends(require_role(RoleEnum.admin))])
def list_requests(session: Session = Depends(get_session), status_filter: Optional[RequestStatus] = None):
    query = select(BloodRequest)
    if status_filter:
        query = query.where(BloodRequest.status == status_filter)
    return session.exec(query).all()


class RequestDecision(BaseModel):
    decision: Literal["approve", "reject"]


@router.post("/{request_id}/process", response_model=RequestRead, dependencies=[Depends(require_role(RoleEnum.admin))])
def process_request(request_id: int, payload: RequestDecision, session: Session = Depends(get_session)):
    req = session.get(BloodRequest, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != RequestStatus.pending:
        raise HTTPException(status_code=400, detail="Request already processed")

    if payload.decision == "approve":
        req.status = RequestStatus.approved
    else:
        req.status = RequestStatus.rejected

    session.add(req)
    session.commit()
    session.refresh(req)
    return req


@router.post("/{request_id}/fulfill", response_model=RequestRead, dependencies=[Depends(require_role(RoleEnum.admin))])
def fulfill_request(request_id: int, session: Session = Depends(get_session)):
    req = session.get(BloodRequest, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.status != RequestStatus.approved:
        raise HTTPException(status_code=400, detail="Only approved requests can be fulfilled")

    inventory = session.exec(
        select(BloodInventory).where(
            BloodInventory.blood_group == req.blood_group, BloodInventory.location == (req.fulfillment_location or "main")
        )
    ).first()

    if not inventory or inventory.quantity_ml < req.quantity_ml:
        raise HTTPException(status_code=400, detail="Insufficient inventory to fulfill request")

    inventory.quantity_ml -= req.quantity_ml
    inventory.updated_at = datetime.utcnow()

    req.status = RequestStatus.fulfilled
    req.fulfilled_at = datetime.utcnow()

    session.add(inventory)
    session.add(req)
    session.commit()
    session.refresh(req)
    return req
