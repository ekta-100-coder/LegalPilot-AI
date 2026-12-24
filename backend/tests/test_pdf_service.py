import fitz
from app.pdf_service import extract_pdf_text


def make_pdf(text: str) -> bytes:
    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), text)
    data = document.tobytes()
    document.close()
    return data


def test_extract_pdf_text():
    text, pages = extract_pdf_text(make_pdf("LegalPilot test document"))
    assert "LegalPilot test document" in text
    assert pages == 1


def test_empty_pdf_is_rejected():
    document = fitz.open()
    document.new_page()
    content = document.tobytes()
    document.close()
    try:
        extract_pdf_text(content)
    except ValueError as exc:
        assert str(exc) == "SCANNED_PDF_NOT_SUPPORTED"
    else:
        raise AssertionError("Expected an unsupported scanned/empty PDF error")
