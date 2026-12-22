from pydantic import BaseModel


class ApiResponse[T](BaseModel):
    success: bool = True
    message: str | None = None
    data: T
