import datetime as dt
import hashlib
import json
import re
from urllib.parse import urlsplit

from session_hook import write_private


REPO=re.compile(r'(gh|bb):[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/(?!\.{1,2}$)[a-zA-Z0-9_.-]+')
LIMITS={'title':2048,'note':1400,'lane':20,'type':20,'url':4096,'session':128,'ref':1024,
        'feature':1600,'due':10,'priority':10,'sourceUrl':4096,'sourceRepo':512,'sessionUrl':4096}
OPTIONS={'lane':{'To do','In progress','Needs me','Done'},'type':{'Task','Review','Read','Feature','Build'},
         'priority':{'Normal','High','Low'}}


def catalog_id(repos):
    return hashlib.sha256(json.dumps(repos,ensure_ascii=True).encode()).hexdigest()[:24]


def validate_link(link,provider=False):
    if not link:
        return
    u=urlsplit(link)
    if (not u.hostname or u.scheme!='https' or u.username is not None or u.password is not None
            or any(c.isspace() or ord(c)<32 or c=='\\' for c in link)):
        raise ValueError('Invalid link')
    if provider and u.netloc not in ('github.com','bitbucket.org'):
        raise ValueError('Unknown provider')
    if u.port==0:
        raise ValueError('Invalid port')


def validate_cards(req):
    if not isinstance(req,dict) or set(req)!={'version','tasks'} or type(req['version']) is not int:
        raise ValueError('Version required')
    tasks=req['tasks']
    if not isinstance(tasks,list) or len(tasks)>2500:
        raise ValueError('Invalid task list')
    ids=set()
    parents=set()
    children=set()
    for card in tasks:
        if not isinstance(card,dict) or not set(card)<=(LIMITS.keys()|{'id','done','completedAt','parentId'}):
            raise ValueError('Invalid card')
        key=card.get('id')
        if type(key) is not int or not 0<key<=9007199254740991 or key in ids:
            raise ValueError('Invalid card ID')
        ids.add(key)
        if 'parentId' in card:
            if type(card['parentId']) is not int:
                raise ValueError('Invalid parent ID')
            parents.add(card['parentId'])
            children.add(key)
        if type(card.get('done',False)) is not bool:
            raise ValueError('Invalid completion state')
        if 'completedAt' in card and (type(card['completedAt']) is not int or not 0<=card['completedAt']<=8640000000000000):
            raise ValueError('Invalid timestamp')
        for field,limit in LIMITS.items():
            value=card.get(field,'')
            if not isinstance(value,str) or len(value)>limit:
                raise ValueError('Invalid card text')
            if field in card and field in OPTIONS and value not in OPTIONS[field]:
                raise ValueError('Invalid choice')
        if not card.get('title','').strip():
            raise ValueError('Missing card title')
        if 'done' in card and 'lane' in card and card['done']!=(card['lane']=='Done'):
            raise ValueError('Inconsistent completion state')
        if card.get('due') and dt.date.fromisoformat(card['due']).isoformat()!=card['due']:
            raise ValueError('Invalid date')
        for field in ('url','sourceUrl','sessionUrl'):
            validate_link(card.get(field),field=='sourceUrl')
    if not parents <= ids-children:
        raise ValueError('Subcards require a top-level parent')
    return tasks


def local_names(path):
    if not path.exists():
        return []
    names=json.loads(path.read_text(encoding='utf8'))
    if not isinstance(names,list) or any(not isinstance(n,str) or not REPO.fullmatch(n) for n in names):
        raise ValueError('Invalid local repository list')
    return names


def with_local_names(settings,names):
    original=settings.get('repositories',[])
    known={name.lower() for name in original}
    result=dict(settings,repositories=list(original))
    result.setdefault('brief',original[:3])
    for name in names:
        if name.lower() not in known:
            result['repositories'].append(name)
            known.add(name.lower())
    return result


def append_names(path,settings,payload):
    if not isinstance(payload,dict) or set(payload)!={'repositories','revision'}:
        raise ValueError('Missing repository list')
    if payload['revision']!=catalog_id(settings['repositories']):
        raise FileExistsError('Refresh catalog')
    names=payload['repositories']
    if not isinstance(names,list) or not 1<=len(names)<=25:
        raise ValueError('Choose 1 to 25 repos')
    if any(not isinstance(n,str) or len(n)>256 or not REPO.fullmatch(n) for n in names):
        raise ValueError('Invalid provider or name')
    existing=local_names(path)
    current=with_local_names(settings,existing)
    if current['repositories']!=settings['repositories']:
        raise FileExistsError('Restart to load new repositories')
    updated=with_local_names(settings,names)
    added=updated['repositories'][len(settings['repositories']):]
    if added:
        write_private(path,existing+added)
    return updated
