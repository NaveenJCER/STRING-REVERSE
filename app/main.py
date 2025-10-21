from fastapi import FastAPI

from app.core.database import init_db
from app.routers import auth, donations, inventory, requests as requests_router


def create_app() -> FastAPI:
    app = FastAPI(title="Blood Bank Management System")

    @app.on_event("startup")
    def on_startup() -> None:  # pragma: no cover - side-effectful
        init_db()

    @app.get("/health")
    def health():
        return {"status": "ok"}

    app.include_router(auth.router)
    app.include_router(inventory.router)
    app.include_router(donations.router)
    app.include_router(requests_router.router)
    return app


app = create_app()
