from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import MenuItem, SPPG, School, UserAccount
from ..schemas import LoginRequest, MenuItemOut, SPPGOut, SchoolOut, TokenResponse
from ..services.security import create_access_token, get_current_user, verify_password

router = APIRouter(prefix="/v1", tags=["Auth & Master Data"])


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = (
        db.query(UserAccount)
        .filter(UserAccount.phone == payload.phone, UserAccount.active.is_(True))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nomor HP atau kata sandi salah",
        )
    token = create_access_token({"sub": user.id, "role": user.role})
    return TokenResponse(
        access_token=token,
        user={
            "id": user.id,
            "name": user.name,
            "role": user.role,
            "sppg_id": user.sppg_id,
            "region_scope": user.region_scope,
        },
    )


@router.get("/auth/me")
def me(user: UserAccount = Depends(get_current_user)):
    return {
        "id": user.id,
        "name": user.name,
        "role": user.role,
        "sppg_id": user.sppg_id,
        "region_scope": user.region_scope,
    }


@router.get("/sppg", response_model=list[SPPGOut])
def list_sppg(db: Session = Depends(get_db)):
    return db.query(SPPG).filter(SPPG.active.is_(True)).order_by(SPPG.name).all()


@router.get("/schools", response_model=list[SchoolOut])
def list_schools(sppg_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(School)
    if sppg_id:
        q = q.filter(School.sppg_id == sppg_id)
    return q.order_by(School.name).all()


@router.get("/menu-items", response_model=list[MenuItemOut])
def list_menu_items(db: Session = Depends(get_db)):
    return db.query(MenuItem).order_by(MenuItem.name).all()
