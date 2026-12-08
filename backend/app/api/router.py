from fastapi import APIRouter

from app.api.routes import (
    applications,
    auth,
    branches,
    complaints,
    dashboard,
    documents,
    electricity,
    invoices,
    me,
    notices,
    notifications,
    reports,
    rooms,
    shared_areas,
    tenants,
    users,
    vehicles,
)

api_router = APIRouter()
for module in (
    auth,
    users,
    branches,
    rooms,
    shared_areas,
    tenants,
    applications,
    documents,
    vehicles,
    electricity,
    invoices,
    complaints,
    notices,
    notifications,
    me,
    dashboard,
    reports,
):
    api_router.include_router(module.router)
