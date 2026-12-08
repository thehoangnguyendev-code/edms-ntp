"""DEV only (2026-12-06, DEC-DOC-2026-12-06-01). Step 1 of the online record run: makes the test APD file (a list of computerised systems), creates the document and a draft in the system.
The ids go to state.json for the next steps. Nothing is deleted. DEVPW from the environment."""
import json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'uat_2026_10_31'))
sys.stdout.reconfigure(encoding='utf-8')
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import U
from docx import Document
from docx.shared import Pt, Cm

path = os.path.join(HERE, 'APD_danh_muc_he_thong_may_tinh_hoa.docx')
d = Document()
d.styles['Normal'].font.name = 'Arial'; d.styles['Normal'].font.size = Pt(10)
for s in d.sections: s.left_margin = s.right_margin = Cm(1.8)
d.add_heading('DANH MỤC HỆ THỐNG MÁY TÍNH HOÁ CỦA NHÀ MÁY', level=1)
d.add_paragraph('Phụ lục thử nghiệm (dữ liệu giả, chỉ dùng trên DEV).')
sig = d.add_table(rows=2, cols=3); sig.style = 'Table Grid'
for i, t in enumerate(('Người chuẩn bị', 'Người rà soát', 'Người phê duyệt')): sig.rows[0].cells[i].text = t
d.add_paragraph('Hướng dẫn: mỗi hệ thống một dòng; cập nhật sau khi thẩm định hoặc khi hệ thống thay đổi.')
t = d.add_table(rows=1, cols=5); t.style = 'Table Grid'
for i, h in enumerate(('Mã hệ thống', 'Tên hệ thống', 'Bộ phận', 'Phân loại GAMP', 'Ngày thẩm định')): t.rows[0].cells[i].text = h
for row in (('CS-001', 'EQMS', 'QA', '4', '12/11/2026'), ('CS-002', 'Phần mềm máy TOC', 'QC', '3', '02/03/2026')):
    cells = t.add_row().cells
    for i, v in enumerate(row): cells[i].text = v
d.save(path)
print('file', path)

admin, dco, qa = U('admin'), U('dco.test1'), U('approver.test1')
name = f'Danh mục hệ thống máy tính hoá (thử {time.strftime("%H%M")})'
doc = admin.call('POST', '/documents', {'documentName': name, 'documentType': 'Addendum or Annex or Appendix', 'businessUnit': 'Quality Unit', 'department': 'Quality Assurance',
                                        'author': admin.user['id'], 'language': 'Vietnamese', 'requiresTraining': False, 'description': 'Online record test 2026-12-06', 'isTemplate': False,
                                        'coAuthorIds': [], 'reviewerUserIds': [dco.user['id']], 'approverUserIds': [qa.user['id']], 'relatedDocumentIds': [], 'correlatedDocumentIds': []})
print(json.dumps({k: doc.get(k) for k in ('id', 'documentNumber', 'status')}, ensure_ascii=False))
rev = doc.get('currentRevisionId') or doc.get('revisionId')
if not rev:
    revs = admin.call('GET', f"/documents/{doc['id']}/revisions")
    revs = revs.get('data', revs) if isinstance(revs, dict) else revs
    rev = revs[0]['id'] if revs else None
json.dump({'documentId': doc['id'], 'number': doc['documentNumber'], 'revisionId': rev, 'name': name}, open(os.path.join(HERE, 'state.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print('revision', rev)
