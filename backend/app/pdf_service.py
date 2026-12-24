import fitz


def extract_pdf_text(content: bytes) -> tuple[str, int]:
    document = fitz.open(stream=content, filetype="pdf")
    if document.needs_pass:
        document.close()
        raise ValueError("PASSWORD_PROTECTED_PDF")
    if document.page_count == 0:
        document.close()
        raise ValueError("EMPTY_PDF")
    pages: list[str] = []
    for page in document:
        pages.append(page.get_text("text"))
    document.close()
    text = "\n".join(pages).strip()
    if not text:
        raise ValueError("SCANNED_PDF_NOT_SUPPORTED")
    return text, len(pages)
