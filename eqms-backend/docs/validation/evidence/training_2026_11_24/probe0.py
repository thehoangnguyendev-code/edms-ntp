"""Probe: the pieces the run needs exist (an approved assessment, the people, the heads), and what the server says to a self-reading session that has a test."""
from lib24 import *

step('probe')
print('assessment', approved_assessment())
for u in (HEAD_QA, HEAD_QC, HEAD_PROD, 'uat31.s1.pass1', 'uat31.s1.fail'):
    print(u, uid(u))
aid = new_activity('probe mixed method')
for method, assess in (('SELF_READING', 'TEST'), ('CLASSROOM', 'SELF_READING_CONFIRMATION'), ('SELF_READING', 'SELF_READING_CONFIRMATION')):
    code, d, t = attempt(admin, 'POST', f'/training/activities/{aid}/sessions', {'method': method, 'assessmentMethod': assess, 'externalTrainerName': 'RUN24 Trainer', 'scheduledOn': TODAY_S,
                                                                                  'locationType': 'ONSITE', 'venue': room(), 'topics': [{'topicText': 'probe'}]})
    print(method, assess, '->', code, t[:120])
attempt(admin, 'POST', f'/training/activities/{aid}/cancel', {'version': get(aid)['version'], 'reason': 'RUN24 probe', 'signatureToken': sign(admin)})
print('probe activity', get(aid)['trainingNumber'], get(aid)['status'])
