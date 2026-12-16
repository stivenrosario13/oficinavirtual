"""Apply the workbook defaults and normalize OOXML prefixes for ExcelJS."""
import os
from pathlib import Path
import re
import runpy
import sys
from zipfile import ZIP_DEFLATED, ZipFile

path = Path(sys.argv[1])
skill_formatter = sys.argv[2]
if not hasattr(os, "fchmod"):
    os.fchmod = lambda *_: None
sys.argv = [skill_formatter, str(path), "--middle", "--print-input", "Agencias", "--print-support", "Artículos"]
sys.path.insert(0, str(Path(skill_formatter).parent))
runpy.run_path(skill_formatter, run_name="__main__")

temporary = path.with_suffix(".tmp")
main_namespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
with ZipFile(path) as source, ZipFile(temporary, "w", ZIP_DEFLATED) as target:
    for item in source.namelist():
        data = source.read(item)
        if item.startswith("xl/") and item.endswith(".xml") and "/theme/" not in item:
            xml = data.decode("utf-8-sig")
            prefix = re.search(r'xmlns:(\w+)="' + re.escape(main_namespace) + '"', xml)
            if prefix:
                xml = xml.replace(prefix[0], f'xmlns="{main_namespace}"')
                xml = re.sub(r"(<\/?)" + prefix[1] + ":", r"\1", xml)
            data = xml.encode("utf-8")
        target.writestr(item, data)
temporary.replace(path)
