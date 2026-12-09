"""Puts the failed backend tests on the summary page of the CI run, so nobody has to open the long log. Run from eqms-backend."""
import glob
import xml.etree.ElementTree as ET

found = []
for report in glob.glob("target/surefire-reports/TEST-*.xml"):
    for case in ET.parse(report).getroot().findall("testcase"):
        problem = case.find("failure")
        if problem is None:
            problem = case.find("error")
        if problem is not None:
            causes = [line.strip() for line in (problem.text or "").splitlines() if line.startswith("Caused by:")]
            message = causes[-1] if causes else (problem.get("message") or (problem.text or "")[:300])
            found.append(f"{case.get('classname')}.{case.get('name')}: {' '.join(message.split())[:300]}")

if not found:  # the build failed before or outside the tests
    try:
        with open("mvn.log", encoding="utf-8", errors="replace") as log:
            found = [line.rstrip()[:300] for line in log if line.startswith("[ERROR]") or "BUILD" in line][-30:]
    except FileNotFoundError:
        found = ["no test report and no build log"]

# one annotation (GitHub shows only a few per step); %0A is its line break
text = "\n".join([f"{len(found)} line(s)"] + found[:40])[:60000]
print("::error title=Backend test failures::" + text.replace("%", "%25").replace("\r", "").replace("\n", "%0A"))
