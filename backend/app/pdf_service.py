import re
from dataclasses import dataclass

import fitz


@dataclass(frozen=True)
class ExtractedParagraph:
    paragraph_number: int
    page_number: int
    text: str


def _open_text_pdf(content: bytes):
    document = fitz.open(stream=content, filetype="pdf")
    if document.needs_pass:
        document.close()
        raise ValueError("PASSWORD_PROTECTED_PDF")
    if document.page_count == 0:
        document.close()
        raise ValueError("EMPTY_PDF")
    return document


def extract_pdf_text(content: bytes) -> tuple[str, int]:
    document = _open_text_pdf(content)
    try:
        pages = [page.get_text("text") for page in document]
    finally:
        document.close()
    text = "\n".join(pages).strip()
    if not text:
        raise ValueError("SCANNED_PDF_NOT_SUPPORTED")
    return text, len(pages)


def extract_pdf_paragraphs(content: bytes) -> list[ExtractedParagraph]:
    document = _open_text_pdf(content)
    paragraphs: list[ExtractedParagraph] = []
    try:
        for page_number, page in enumerate(document, start=1):
            blocks = page.get_text("blocks", sort=True)
            for block in blocks:
                if len(block) < 7 or block[6] != 0:
                    continue
                for paragraph in re.split(r"\n\s*\n", block[4]):
                    text = re.sub(r"\s+", " ", paragraph).strip()
                    if text:
                        paragraphs.append(
                            ExtractedParagraph(
                                paragraph_number=len(paragraphs) + 1,
                                page_number=page_number,
                                text=text,
                            )
                        )
    finally:
        document.close()
    if not paragraphs:
        raise ValueError("SCANNED_PDF_NOT_SUPPORTED")
    return paragraphs
