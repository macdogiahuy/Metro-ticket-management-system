"""Export sanitized, reproducible QA evidence from one completed local run."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET

parser = argparse.ArgumentParser()
parser.add_argument('--backend-results', type=Path, required=True)
parser.add_argument('--evidence', type=Path, default=Path('docs/qa/evidence/qa03-2026-12-09'))
args = parser.parse_args()
dest = args.evidence
dest.mkdir(parents=True, exist_ok=True)


def write(name, data):
    (dest / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


backend = []
for path in sorted(args.backend_results.glob('*.trx')):
    root = ET.parse(path).getroot()
    counters = next(element for element in root.iter() if element.tag.endswith('}Counters'))
    assert int(counters.attrib['failed']) == 0 and int(counters.attrib['notExecuted']) == 0
    tests = []
    for element in root.iter():
        if element.tag.endswith('}UnitTestResult'):
            tests.append({key: element.attrib.get(key) for key in ['testName', 'outcome', 'duration']})
    metrics = []
    for element in root.iter():
        if element.tag.endswith('}StdOut') and element.text:
            metrics += [line.strip() for line in element.text.splitlines()
                        if line.strip().startswith(('QR smoke:', 'Sequential DB SELECT 1 probe:'))]
    backend.append({'source': str(path).replace('\\', '/'), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                    'counters': counters.attrib, 'tests': tests, 'performanceSmoke': metrics})
assert len(backend) == 2, 'Use one fresh directory containing the unit and integration TRX only.'
names = [test['testName'] for assembly in backend for test in assembly['tests']]
assert len(names) == len(set(names)), 'Duplicate test results would inflate coverage.'
write('regression.json', {'total': len(names), 'passed': len(names), 'failed': 0, 'skipped': 0,
                          'scope': 'Unit + real PostgreSQL integration; not UI/UAT acceptance', 'assemblies': backend})

frontend = json.loads(Path('output/qa03/frontend-tests-final.json').read_text(encoding='utf-8'))
write('frontend-tests.json', {key: frontend[key] for key in ['numTotalTests', 'numPassedTests', 'numFailedTests', 'numPendingTests']} |
      {'tests': [{'title': test['fullName'], 'status': test['status'], 'duration': test.get('duration')}
                 for suite in frontend['testResults'] for test in suite['assertionResults']]})

browser = json.loads((dest / 'final/results.json').read_text(encoding='utf-8'))
issues = {
    'TC-UC01-02': ('Fail', 'QA03-B01: password boundaries/character groups differ from SRS'),
    'TC-UC04-01': ('Fail', 'QA03-B03: reset request UI is unavailable'),
    'TC-UC04-02': ('Blocked', 'QA03-B03: no reset flow for OTP boundary testing'),
    'TC-UC04-03': ('Blocked', 'QA03-B03: no reset flow for locked-account testing'),
    'TC-NFR-01': ('Blocked', 'No SRS reference load/dataset; gate smoke is recorded separately'),
    'TC-NFR-05': ('Fail', 'QA03-B02: serious/critical booking accessibility findings'),
    'TC-NFR-06': ('Blocked', '2-hour soak and backup/restore not executed in this local run'),
    'TC-NFR-07': ('Blocked', 'SMTP delivery disabled; local provider/health stubs do not prove delivery'),
    'S01': ('Fail', 'Password policy and UC04 remain open; eligibility UI lifecycle incomplete'),
    'S02': ('Not Run', 'DEMO OD variant executed; original NET/F1 and full ETA/suggestion steps not executed'),
    'S03': ('Blocked', 'Controlled local provider executed; actual MoMo TEST excluded by local-only scope'),
    'S04': ('Blocked', 'Manual signed QR flow executed; physical camera/upload scope incomplete'),
    'S05': ('Blocked', 'Lookup executed; QR replacement OTP/email and counter checkout incomplete'),
    'S06': ('Not Run', 'Workspace/auth/notice variants executed; complete admin/report UAT not executed'),
}
cases = []
for line in Path('docs/qa/TEST-CASES.md').read_text(encoding='utf-8').splitlines():
    match = re.match(r'^\|\s*(TC-[A-Z0-9-]+|S0[1-6])\s*\|', line)
    if not match:
        continue
    case_id = match.group(1)
    status, reason = issues.get(case_id, ('Not Run', 'Full parent case/parameter variants not executed; see narrower browser evidence and separate regression results'))
    cases.append({'caseId': case_id, 'status': status, 'reason': reason, 'definition': line.strip()})
assert len(cases) == 138 and len({case['caseId'] for case in cases}) == 138
write('case-ledger.json', {'baseline': 'docs/qa/TEST-CASES.md', 'parentCases': len(cases),
                          'counts': dict(Counter(case['status'] for case in cases)),
                          'note': 'Parent case statuses are conservative. Automated scenarios are partial variants; test counts do not mean 27/27 UC or 138/138 cases passed.',
                          'executedVariants': [{'scenario': result['id'], 'references': result['cases'], 'status': result['status']}
                                               for result in browser['results']], 'cases': cases})

for source, target in [('output/qa03/verify.log', 'schema-verify.txt'),
                       ('output/qa03/frontend-lint-final.log', 'frontend-lint.txt'),
                       ('output/qa03/frontend-build-final.log', 'frontend-build.txt'),
                       ('output/qa03/backend-build.log', 'backend-build.txt')]:
    text = Path(source).read_text(encoding='utf-8-sig', errors='replace')
    # Windows PowerShell 5 redirects native output as UTF-16.
    if '\x00' in text:
        text = Path(source).read_text(encoding='utf-16')
    (dest / target).write_text(text, encoding='utf-8')
print(json.dumps({'backend': len(names), 'frontend': frontend['numTotalTests'],
                  'browser': {key: browser[key] for key in ['total', 'passed', 'failed']},
                  'parentCases': dict(Counter(case['status'] for case in cases))}))
