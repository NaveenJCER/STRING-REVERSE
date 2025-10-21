from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from sqlmodel import Field, SQLModel


class RoleEnum(str, Enum):
    admin = "admin"
    staff = "staff"


class BloodGroup(str, Enum):
    A_pos = "A+"
    A_neg = "A-"
    B_pos = "B+"
    B_neg = "B-"
    AB_pos = "AB+"
    AB_neg = "AB-"
    O_pos = "O+"
    O_neg = "O-"


class DonationStatus(str, Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class RequestStatus(str, Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"
    fulfilled = "fulfilled"


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True)
    hashed_password: str
    full_name: str
    role: RoleEnum = Field(default=RoleEnum.staff)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class BloodInventory(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    blood_group: BloodGroup = Field(index=True)
    quantity_ml: int = Field(ge=0, default=0)
    location: str = Field(default="main", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class Donation(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    donor_name: str
    contact: Optional[str] = None
    blood_group: BloodGroup
    quantity_ml: int = Field(gt=0)
    location: str = Field(default="main")
    status: DonationStatus = Field(default=DonationStatus.pending)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    processed_by_id: Optional[int] = Field(default=None, foreign_key="user.id")


class BloodRequest(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    requester_name: str
    hospital_name: Optional[str] = None
    blood_group: BloodGroup
    quantity_ml: int = Field(gt=0)
    status: RequestStatus = Field(default=RequestStatus.pending)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    processed_by_id: Optional[int] = Field(default=None, foreign_key="user.id")
    fulfilled_by_id: Optional[int] = Field(default=None, foreign_key="user.id")
    fulfillment_location: Optional[str] = Field(default="main")
    fulfilled_at: Optional[datetime] = None
