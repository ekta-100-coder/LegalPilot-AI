from pathlib import Path
import uuid
import re


class LocalStorage:
    def __init__(self, base_directory: str) -> None:
        self.base_directory = Path(base_directory)
        self.base_directory.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def safe_filename(filename: str) -> str:
        filename = re.sub(r"[^A-Za-z0-9._-]", "_", filename).strip("._")
        return filename or "document.pdf"

    def save(self, owner_id: uuid.UUID, filename: str, content: bytes) -> str:
        owner_directory = self.base_directory / str(owner_id)
        owner_directory.mkdir(parents=True, exist_ok=True)
        storage_key = f"{uuid.uuid4()}-{self.safe_filename(filename)}"
        path = owner_directory / storage_key
        path.write_bytes(content)
        return str(path.relative_to(self.base_directory)).replace("\\", "/")

    def read(self, storage_key: str) -> bytes:
        path = (self.base_directory / storage_key).resolve()
        root = self.base_directory.resolve()
        if root not in path.parents:
            raise ValueError("Invalid storage key")
        return path.read_bytes()

    def delete(self, storage_key: str) -> None:
        path = (self.base_directory / storage_key).resolve()
        root = self.base_directory.resolve()
        if root not in path.parents:
            raise ValueError("Invalid storage key")
        path.unlink(missing_ok=True)
