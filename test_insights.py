import datetime as dt
import json
from unittest.mock import patch

import branchview as bv
import insights
from test_workspace import WorkspaceServer


class InsightsTest(WorkspaceServer):
    def post(self,path,data,status=200):
        return self.http('/ai/'+path,data,status,{'Origin':'http://'+bv.HOST})

    def test_map_preview_and_run(self):
        data=self.snapshot()
        payload=dict(kind='map',provider='chatgpt',asOf=data['asOf'],rows=[[data['events'][0]['ref'],13]])
        with patch.object(bv.CHATGPT,'complete',return_value=json.dumps(dict(features=[dict(id=13,name='Launch')],dependencies=[]))) as send:
            preview=self.post('insights',payload)
            self.assertNotIn('example/site',preview['body'])
            self.post('insights',dict(payload,signature='changed'),422)
            self.post('insights',dict(payload,rows=[['unknown',13]]),422)
            self.post('insights',dict(payload,asOf=1),409)
            send.assert_not_called()
            result=self.post('insights',dict(payload,signature=preview['signature']))
            self.assertEqual(result['names'],{'13':'Launch'})
            self.assertEqual(send.call_args.args[1],preview['body'])
            self.cfg['ai_repositories']=[]
            self.post('insights',payload,422)

    def test_daily_limits_and_dependencies(self):
        e=dict(r=0,kind='pr',title='Launch https://private.example',status='Merged',time=90000000)
        data=insights.prepare('daily',[(e,None),(dict(e,time=1),None)],[],90000000)
        self.assertEqual(len(data['activity']),1)
        self.assertNotIn('private',str(data))
        context=insights.prepare('map',[(e,i) for i in range(100)],[],90000000)
        result=dict(features=[dict(id=i,name='Feature '+str(i)) for i in range(100)],
                    dependencies=[{'from':2,'to':3,'why':'requires feature 3'}])
        self.assertEqual(len(insights.validate('map',context,result)['names']),100)
        result['dependencies'][0]['to']=101
        with self.assertRaises(insights.Error):
            insights.validate('map',context,result)

    def test_schedule_permissions(self):
        self.http('/ai/schedule',{},403)
        self.assertFalse(self.post('schedule',{})['enabled'])
        settings=dict(enabled=True,time='12:00',days=[0,1],provider='local')
        for changes in (dict(time='25:60'),dict(days=[]),dict(provider='unknown')):
            self.post('schedule',dict(settings,**changes),422)
        self.post('schedule',settings)
        self.assertEqual(self.post('schedule',{})['time'],'12:00')

    def test_scheduled_ai_once_per_day_with_catchup(self):
        path=self.home/'standups.json'
        monday=dt.datetime(2026,12,28,8,0,tzinfo=dt.timezone.utc)
        cards=[dict(title='Release',done=True,completedAt=int(monday.timestamp()*1000),notes='sensitive'),
               dict(title='Old',done=True,completedAt=1),dict(title='Pending',lane='Needs me'),
               dict(title='Archived',archived=True)]
        def run(now):
            insights.tick(path,now,lambda:dict(tasks=cards),bv.CHATGPT,None)
        settings=dict(enabled=True,time='09:15',days=[0,2],provider='chatgpt')
        insights.schedule(path,settings,monday)
        with patch.object(bv.CHATGPT,'complete',return_value='{"text":"Finished release"}') as send:
            run(monday.replace(hour=9,minute=14))
            send.assert_not_called()
            run(monday.replace(hour=11))
            run(monday.replace(hour=12))
            run(monday+dt.timedelta(days=1,hours=4))
            send.assert_called_once()
            body=send.call_args.args[1]
            self.assertIn('Release',body)
            self.assertIn('On hold',body)
            for value in ('sensitive','Old','Archived'):
                self.assertNotIn(value,body)
            self.assertEqual(insights.load(path)['draft'],'Finished release')
            insights.schedule(path,dict(settings,enabled=False),monday)
            run(monday+dt.timedelta(days=2,hours=4))
            send.assert_called_once()

    def test_local_schedule_starts_next_day_after_cutoff(self):
        path=self.home/'standups.json'
        now=dt.datetime(2026,12,28,11,0,tzinfo=dt.timezone.utc)
        insights.schedule(path,dict(enabled=True,time='10:00',days=[0,1],provider='local'),now)
        def run(at):
            insights.tick(path,at,lambda:dict(tasks=[dict(title='Review')]),None,None)
        run(now)
        self.assertNotIn('draft',insights.load(path))
        run(now+dt.timedelta(days=1))
        self.assertIn('Review',insights.load(path)['draft'])

    def test_saved_card_permissions_and_preview_change(self):
        self.cfg['ai_repositories']=[self.specs[0]]
        cards=[dict(title='Allowed',sourceRepo=self.specs[0],note='Private'),
               dict(title='Excluded',sourceRepo=self.specs[1]),
               dict(title='Independent https://private.example',lane='On hold')]
        payload=dict(kind='standup',rows=[],provider='chatgpt')
        with patch.object(bv,'board',return_value=dict(tasks=cards)),patch.object(bv.CHATGPT,'complete') as send:
            preview=self.post('insights',payload)
            self.assertIn('Allowed',preview['body'])
            self.assertIn('Independent',preview['body'])
            for value in ('Private','Excluded','private.example'):
                self.assertNotIn(value,preview['body'])
            cards[0]['title']='Changed'
            self.post('insights',dict(payload,signature=preview['signature']),422)
            send.assert_not_called()

    def test_busy_model_retries_without_duplicate_requests(self):
        path=self.home/'standups.json'
        now=dt.datetime(2026,12,28,8,0,tzinfo=dt.timezone.utc)
        insights.schedule(path,dict(enabled=True,time='09:00',days=[0],provider='chatgpt'),now)
        def run():
            insights.tick(path,now.replace(hour=9),lambda:dict(tasks=[dict(title='Review')]),bv.CHATGPT,None)
        with patch.object(bv.CHATGPT,'complete',return_value='{"text":"Next review"}') as send:
            with bv.briefing.GATE:
                run()
            send.assert_not_called()
            run()
            run()
            send.assert_called_once()

    def test_scoped_generation_and_personal_cards(self):
        data=self.snapshot()
        event=data['events'][0]
        scope=dict(mode='mine',repos=[self.specs[0]],people=[],hidden=[],prOnly=False)
        payload=dict(kind='standup',scope=scope,generate=True,provider='chatgpt',
                     asOf=data['asOf'],rows=[[event['ref'],event['t']]])
        bv.CACHE['data']['events'][0].update(time=int(bv.time.time()*1000),mine=False,reason='')
        with patch.object(bv,'board',return_value=dict(tasks=[dict(title='Personal task')])),patch.object(bv.CHATGPT,'complete',return_value='{"text":"Done"}') as send:
            self.post('insights',payload,422)
            send.assert_not_called()
            bv.CACHE['data']['events'][0]['mine']=True
            self.assertEqual(self.post('insights',payload)['text'],'Done')
            self.assertIn('Personal task',send.call_args.args[1])
            scope['mode']='team'
            self.post('insights',payload)
            self.assertNotIn('Personal task',send.call_args.args[1])
            scope.update(mode='custom',people=['unrelated'])
            self.post('insights',payload,422)
            scope['people']=[data['people'][event['p']]]
            self.post('insights',payload)
            self.assertNotIn('Personal task',send.call_args.args[1])

    def test_scheduled_team_omits_private_board(self):
        path=self.home/'standups.json'
        now=dt.datetime(2026,12,28,8,0,tzinfo=dt.timezone.utc)
        scope=dict(mode='team',repos=[self.specs[0]],people=[],hidden=[],prOnly=False)
        insights.schedule(path,dict(enabled=True,time='09:00',days=[0],provider='local',scope=scope),now)
        def activity(saved,stamp):
            self.assertEqual(saved,scope)
            return [(dict(r=0,time=stamp,kind='pr',status='Merged',title='Team launch'),None)]
        insights.tick(path,now.replace(hour=9),None,None,None,activity)
        self.assertIn('Team launch',insights.load(path)['draft'])
