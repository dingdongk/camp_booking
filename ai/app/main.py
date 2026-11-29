from fastapi import FastAPI
from app.logging_config import RequestLoggingMiddleware

app = FastAPI(title="VietCamp AI service")
app.add_middleware(RequestLoggingMiddleware)


@app.get("/health")
def health() -> dict:
    return {"ok": True}
