import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, nextCounter, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, table } from './html.js';
import { flashRedirect, idParam, optionalDate, parseCount, render, requireUser, text, UserError } from './pages/common.js';

const resolutionRef=n=>`RES/${new Date().getFullYear()}/${String(n).padStart(4,'0')}`;

function governancePage(r){
  requireUser(r,'admin.view');
  const db=r.c.db,editable=can(r.user,'governance.manage');
  const today=new Date().toISOString().slice(0,10);
  const meetings=many(db,`SELECT m.*,u.name creator,
    (SELECT COUNT(*) FROM meeting_attendance a WHERE a.meeting_id=m.id AND a.attendance_status IN ('PRESENT','ONLINE')) present_count,
    (SELECT COUNT(*) FROM meeting_agenda_items g WHERE g.meeting_id=m.id) agenda_count,
    (SELECT COUNT(*) FROM meeting_resolutions x WHERE x.meeting_id=m.id) resolution_count,
    (SELECT COUNT(*) FROM committee_actions c WHERE c.meeting_id=m.id) action_count
    FROM committee_meetings m LEFT JOIN users u ON u.id=m.created_by
    ORDER BY m.meeting_on DESC,m.id DESC LIMIT 100`);
  const users=many(db,`SELECT u.id,u.name,u.role,u.relation,
    (SELECT r.person_name FROM committee_roster_user_links l JOIN committee_roster r ON r.id=l.roster_id
      WHERE l.user_id=u.id AND l.status='VERIFIED' AND r.review_status='VERIFIED'
      AND r.term_start<=? AND (r.term_end IS NULL OR r.term_end>=?) LIMIT 1) committee_person
    FROM users u WHERE u.active=1 ORDER BY u.role,u.name COLLATE NOCASE`,today,today);
  const officers=users.filter(u=>u.role!=='MEMBER');
  const agendas=many(db,'SELECT * FROM meeting_agenda_items ORDER BY meeting_id,item_no');
  const attendance=many(db,`SELECT a.*,u.name,u.role,
    (SELECT r.person_name FROM committee_roster_user_links l JOIN committee_roster r ON r.id=l.roster_id
      WHERE l.user_id=u.id AND l.status='VERIFIED' AND r.review_status='VERIFIED'
      AND r.term_start<=? AND (r.term_end IS NULL OR r.term_end>=?) LIMIT 1) committee_person
    FROM meeting_attendance a JOIN users u ON u.id=a.user_id ORDER BY a.meeting_id,u.name`,today,today);
  const resolutions=many(db,`SELECT x.*,m.title meeting_title,p.name proposer,s.name seconder,
    (SELECT r.person_name FROM committee_roster_user_links l JOIN committee_roster r ON r.id=l.roster_id WHERE l.user_id=p.id AND l.status='VERIFIED' AND r.review_status='VERIFIED' LIMIT 1) proposer_committee_name,
    (SELECT r.person_name FROM committee_roster_user_links l JOIN committee_roster r ON r.id=l.roster_id WHERE l.user_id=s.id AND l.status='VERIFIED' AND r.review_status='VERIFIED' LIMIT 1) seconder_committee_name
    FROM meeting_resolutions x
    JOIN committee_meetings m ON m.id=x.meeting_id LEFT JOIN users p ON p.id=x.proposer_user_id LEFT JOIN users s ON s.id=x.seconder_user_id
    ORDER BY x.created_at DESC LIMIT 200`);
  render(r,{title:'AGM & governance engine',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA GOVERNANCE · MEETING-TO-RESOLUTION CONTROL</p>
      <h1>AGM & Governance Engine</h1>
      <p class="muted">A structured workflow for meeting preparation, agenda, attendance, quorum evidence, motions, voting, resolutions and accountable follow-up actions.</p>
      <p><a href="/admin/meeting-decision-readiness">Open the Meeting Decision Readiness Radar →</a></p>
    </header>
    <section class="grid-cards">
      ${card('Meetings',String(meetings.length),'Committee, AGM, SGM and other')}
      ${card('Agenda items',String(agendas.length),'Structured meeting plan')}
      ${card('Resolutions',String(resolutions.length),'Recorded decisions')}
      ${card('Follow-up actions',String(meetings.reduce((n,m)=>n+m.action_count,0)),'Linked to meeting records')}
    </section>
    <section class="panel">
      <h2>Meeting governance register</h2>
      <p class="muted">Quorum threshold is entered from the meeting's applicable approved rules or professional advice. The app does not assume a statutory quorum or determine voting eligibility from legal records.</p>
      ${table([{label:'Meeting / type'},{label:'Date'},{label:'Quorum rule'},{label:'Present / online'},{label:'Agenda'},{label:'Resolutions'},{label:'Actions'}],
        meetings.map(m=>[html`<strong>${m.title}</strong><br><small>${m.meeting_type} · ${m.creator||'—'}</small>`,fmtDate(m.meeting_on),m.quorum_required?String(m.quorum_required)+' required': 'Not configured',badge(m.quorum_required?(m.present_count>=m.quorum_required?'Quorum reached':'Quorum not reached'):'Not assessed',m.quorum_required?(m.present_count>=m.quorum_required?'good':'warn'):'muted'),String(m.agenda_count),String(m.resolution_count),String(m.action_count)]),
        {empty:'No meetings in the register. Create a meeting in the Meetings module first.'})}
    </section>
    <section class="panel">
      <h2>Configure meeting & quorum evidence</h2>
      ${editable?form({action:'/admin/governance/meeting-settings',csrf:r.csrf,submit:'Save meeting governance settings',body:html`
        ${field({label:'Meeting',name:'meeting_id',type:'select',required:true,options:[{value:'',label:'Choose meeting'},...meetings.map(m=>({value:m.id,label:fmtDate(m.meeting_on)+' · '+m.title}))]})}
        ${field({label:'Quorum threshold (number of attendees)',name:'quorum_required',type:'number',min:'1',max:'10000',required:true,placeholder:'Enter the approved threshold'})}
        ${field({label:'Notice / circular / rule reference',name:'notice_reference',required:true,placeholder:'Document vault reference or governing rule citation'})}
      `}) : '<p class="muted">Only the Chairman or Secretary can update meeting governance settings.</p>'}
    </section>
    <section class="panel">
      <h2>Agenda planner</h2>
      ${table([{label:'Meeting'},{label:'Item'},{label:'Presenter'},{label:'Time'},{label:'Status'},{label:'Discussion / decision note'},{label:'Recorded decision'},{label:'Update'}],
        agendas.map(g=>[meetings.find(m=>m.id===g.meeting_id)?.title||'Meeting',String(g.item_no)+'. '+g.title,g.presenter||'—',g.allotted_minutes?g.allotted_minutes+' min':'—',badge(g.status,g.status==='COMPLETED'?'good':g.status==='DEFERRED'?'muted':'warn'),g.discussion_note||'—',resolutions.filter(x=>x.agenda_item_id===g.id).map(x=>x.resolution_no+' · '+x.title+' ('+x.outcome+')').join('; ')||'No linked resolution recorded',editable&&g.status==='OPEN'?form({action:'/admin/governance/agenda/'+g.id,csrf:r.csrf,submit:'Save outcome',body:html`${field({label:'Status',name:'status',type:'select',value:'COMPLETED',options:[{value:'COMPLETED',label:'Completed'},{value:'DEFERRED',label:'Deferred'},{value:'OPEN',label:'Keep open'}]})}${field({label:'Discussion / outcome note',name:'discussion_note',required:true})}`}):'—']),
        {empty:'No agenda items created yet.'})}
      ${editable?form({action:'/admin/governance/agenda',csrf:r.csrf,submit:'Add agenda item',body:html`
        ${field({label:'Meeting',name:'meeting_id',type:'select',required:true,options:[{value:'',label:'Choose meeting'},...meetings.map(m=>({value:m.id,label:fmtDate(m.meeting_on)+' · '+m.title}))]})}
        ${field({label:'Agenda item',name:'title',required:true})}
        ${field({label:'Presenter / responsible person',name:'presenter'})}
        ${field({label:'Allotted minutes',name:'allotted_minutes',type:'number',min:'1',max:'600'})}
      `}) : ''}
    </section>
    <section class="panel">
      <h2>Attendance register</h2>
      <p class="muted">Attendance is recorded against active user accounts. Confirm the voter/member register and identity evidence separately; an app account is not proof of legal voting entitlement.</p>
      ${table([{label:'Meeting'},{label:'Attendee'},{label:'Role'},{label:'Linked committee identity'},{label:'Attendance'},{label:'Record'}],
        attendance.map(a=>[meetings.find(m=>m.id===a.meeting_id)?.title||'Meeting',a.name,a.role,a.committee_person||'Not linked',badge(a.attendance_status,a.attendance_status==='ABSENT'?'muted':'good'),editable?form({action:`/admin/governance/attendance/${a.meeting_id}`,csrf:r.csrf,submit:'Update',body:html`
          <input type="hidden" name="user_id" value="${a.user_id}">
          ${field({label:'Status',name:'attendance_status',type:'select',value:a.attendance_status,options:['PRESENT','ONLINE','ABSENT'].map(x=>({value:x,label:x}))})}
        ` }):'—']),
        {empty:'No attendance has been recorded yet.'})}
      ${editable?form({action:'/admin/governance/attendance',csrf:r.csrf,submit:'Record attendee',body:html`
        ${field({label:'Meeting',name:'meeting_id',type:'select',required:true,options:[{value:'',label:'Choose meeting'},...meetings.map(m=>({value:m.id,label:fmtDate(m.meeting_on)+' · '+m.title}))]})}
        ${field({label:'Registered attendee',name:'user_id',type:'select',required:true,options:[{value:'',label:'Choose active member / officer'},...users.map(u=>({value:u.id,label:u.name+' · '+u.role+(u.committee_person?' · Committee: '+u.committee_person:'')}))]})}
        ${field({label:'Attendance status',name:'attendance_status',type:'select',options:[{value:'PRESENT',label:'Present in person'},{value:'ONLINE',label:'Present online'},{value:'ABSENT',label:'Absent'}]})}
      `}) : ''}
    </section>
    <section class="panel">
      <h2>Resolution book & voting record</h2>
      ${table([{label:'Resolution'},{label:'Meeting / agenda'},{label:'Motion'},{label:'Proposed / seconded'},{label:'Votes for / against / abstain'},{label:'Outcome'},{label:'Evidence'}],
        resolutions.map(x=>[html`<strong>${x.resolution_no}</strong><br>${x.title}`,x.meeting_title+(x.agenda_item_id?' · Agenda #'+(agendas.find(g=>g.id===x.agenda_item_id)?.item_no||'') : ''),x.motion_text,(x.proposer||'—')+(x.proposer_committee_name?' · '+x.proposer_committee_name:'')+' / '+(x.seconder||'—')+(x.seconder_committee_name?' · '+x.seconder_committee_name:''),`${x.votes_for} / ${x.votes_against} / ${x.abstentions}`,badge(x.outcome,x.outcome==='PASSED'?'good':x.outcome==='REJECTED'?'bad':'warn'),x.evidence_reference]),
        {empty:'No resolutions recorded yet.'})}
      ${editable?form({action:'/admin/governance/resolutions',csrf:r.csrf,submit:'Record motion & voting result',body:html`
        ${field({label:'Meeting',name:'meeting_id',type:'select',required:true,options:[{value:'',label:'Choose meeting'},...meetings.map(m=>({value:m.id,label:fmtDate(m.meeting_on)+' · '+m.title}))]})}
        ${field({label:'Agenda item (optional)',name:'agenda_item_id',type:'select',options:[{value:'',label:'Not linked'},...agendas.map(g=>({value:g.id,label:g.item_no+'. '+g.title}))]})}
        ${field({label:'Resolution title',name:'title',required:true})}
        ${field({label:'Exact motion / resolution wording',name:'motion_text',type:'textarea',required:true})}
        ${field({label:'Record type',name:'decision_type',type:'select',options:[{value:'VOTE',label:'Formal vote (quorum required)'},{value:'DEFERRED',label:'Deferred / no vote recorded'}]})}
        ${field({label:'Proposer (required for formal vote)',name:'proposer_user_id',type:'select',options:[{value:'',label:'Not recorded'},...users.map(u=>({value:u.id,label:u.name}))]})}
        ${field({label:'Seconder (required for formal vote)',name:'seconder_user_id',type:'select',options:[{value:'',label:'Not recorded'},...users.map(u=>({value:u.id,label:u.name}))]})}
        ${field({label:'Votes in favour',name:'votes_for',type:'number',min:'0',value:'0'})}
        ${field({label:'Votes against',name:'votes_against',type:'number',min:'0',value:'0'})}
        ${field({label:'Abstentions',name:'abstentions',type:'number',min:'0',value:'0'})}
        ${field({label:'Minutes / signed resolution evidence reference',name:'evidence_reference',required:true})}
        <h3>Optional follow-up action</h3>
        ${field({label:'Action title (leave blank if none)',name:'action_title'})}
        ${field({label:'Action details',name:'action_details',type:'textarea'})}
        ${field({label:'Responsible committee officer',name:'action_owner_id',type:'select',options:[{value:'',label:'Choose if creating an action'},...officers.map(u=>({value:u.id,label:u.name+' · '+u.role}))]})}
        ${field({label:'Action due date',name:'action_due_on',type:'date'})}
      `}) : ''}
    </section>
    <p class="notice">This is a governance recordkeeping and workflow tool, not a statutory minute book or legal opinion. The committee must validate notice periods, quorum, voting eligibility, proxy rules, meeting procedure, required signatures and resolution wording against the applicable Act, Rules, registered bye-laws and professional advice. Only the quorum threshold entered by an authorised officer is checked here.</p>
  `});
}

function saveMeetingSettings(r){
  requireUser(r,'governance.manage');
  const db=r.c.db,meetingId=idParam(r.fields.meeting_id),quorum=parseCount(r.fields.quorum_required),reference=text(r.fields.notice_reference,240);
  if(!quorum||quorum>10000||!reference)throw new UserError('Enter a valid quorum threshold and the source reference used to set it.');
  const meeting=one(db,'SELECT id FROM committee_meetings WHERE id=?',meetingId);
  if(!meeting)throw new UserError('Choose a meeting in the register.');
  transaction(db,()=>{
    run(db,'UPDATE committee_meetings SET quorum_required=?,notice_reference=? WHERE id=?',quorum,reference,meetingId);
    appendAudit(db,{actorId:r.user.id,action:'MEETING_GOVERNANCE_CONFIGURED',entity:'committee_meetings',entityId:meetingId,payload:{quorum_required:quorum,notice_reference:reference}});
  });
  flashRedirect(r,'/admin/governance','ok','Meeting quorum threshold and source reference saved.');
}

function addAgendaItem(r){
  requireUser(r,'governance.manage');
  const db=r.c.db,meetingId=idParam(r.fields.meeting_id),title=text(r.fields.title,240),presenter=text(r.fields.presenter,160),minutesRaw=String(r.fields.allotted_minutes||'').trim(),minutes=minutesRaw?parseCount(minutesRaw):null;
  if(!title||(minutesRaw&&(!minutes||minutes>600)))throw new UserError('Enter a title and a valid time allocation.');
  if(!one(db,'SELECT id FROM committee_meetings WHERE id=?',meetingId))throw new UserError('Choose a meeting in the register.');
  transaction(db,()=>{
    const itemNo=one(db,'SELECT COALESCE(MAX(item_no),0)+1 AS n FROM meeting_agenda_items WHERE meeting_id=?',meetingId).n;
    const saved=run(db,'INSERT INTO meeting_agenda_items(meeting_id,item_no,title,presenter,allotted_minutes,created_by,created_at) VALUES(?,?,?,?,?,?,?)',meetingId,itemNo,title,presenter||null,minutes,r.user.id,new Date().toISOString());
    appendAudit(db,{actorId:r.user.id,action:'MEETING_AGENDA_ITEM_CREATED',entity:'meeting_agenda_items',entityId:saved.lastId,payload:{meeting_id:meetingId,item_no:itemNo,title}});
  });
  flashRedirect(r,'/admin/governance','ok','Agenda item added.');
}

function updateAgendaItem(r){
  requireUser(r,'governance.manage');
  const db=r.c.db,id=idParam(r.params.id),status=text(r.fields.status,20),note=text(r.fields.discussion_note,2000);
  if(!['OPEN','COMPLETED','DEFERRED'].includes(status)||!note)throw new UserError('Choose an agenda status and record a discussion note.');
  const item=one(db,'SELECT * FROM meeting_agenda_items WHERE id=?',id);
  if(!item)throw new UserError('Agenda item not found.');
  if(item.status!=='OPEN')throw new UserError('Closed agenda items cannot be edited.');
  transaction(db,()=>{
    run(db,'UPDATE meeting_agenda_items SET status=?,discussion_note=? WHERE id=?',status,note,id);
    appendAudit(db,{actorId:r.user.id,action:'MEETING_AGENDA_ITEM_UPDATED',entity:'meeting_agenda_items',entityId:id,payload:{meeting_id:item.meeting_id,status}});
  });
  flashRedirect(r,'/admin/governance','ok','Agenda item outcome recorded.');
}

function saveAttendance(r){
  requireUser(r,'governance.manage');
  const db=r.c.db,meetingId=idParam(r.params.id??r.fields.meeting_id),userId=idParam(r.fields.user_id),status=text(r.fields.attendance_status,20);
  if(!['PRESENT','ONLINE','ABSENT'].includes(status))throw new UserError('Choose a valid attendance status.');
  if(!one(db,'SELECT id FROM committee_meetings WHERE id=?',meetingId)||!one(db,'SELECT id FROM users WHERE id=? AND active=1',userId))throw new UserError('Choose a valid meeting and active attendee.');
  transaction(db,()=>{
    run(db,`INSERT INTO meeting_attendance(meeting_id,user_id,attendance_status,recorded_by,recorded_at) VALUES(?,?,?,?,?)
      ON CONFLICT(meeting_id,user_id) DO UPDATE SET attendance_status=excluded.attendance_status,recorded_by=excluded.recorded_by,recorded_at=excluded.recorded_at`,meetingId,userId,status,r.user.id,new Date().toISOString());
    appendAudit(db,{actorId:r.user.id,action:'MEETING_ATTENDANCE_RECORDED',entity:'meeting_attendance',entityId:`${meetingId}:${userId}`,payload:{meeting_id:meetingId,user_id:userId,status}});
  });
  flashRedirect(r,'/admin/governance','ok','Attendance recorded.');
}

function createResolution(r){
  requireUser(r,'governance.manage');
  const db=r.c.db,meetingId=idParam(r.fields.meeting_id),agendaId=r.fields.agenda_item_id?idParam(r.fields.agenda_item_id):null;
  const title=text(r.fields.title,240),motion=text(r.fields.motion_text,4000),decisionType=text(r.fields.decision_type,20)||'VOTE';
  const proposer=r.fields.proposer_user_id?idParam(r.fields.proposer_user_id):null,seconder=r.fields.seconder_user_id?idParam(r.fields.seconder_user_id):null,evidence=text(r.fields.evidence_reference,240);
  const votesFor=parseCount(r.fields.votes_for||'0'),votesAgainst=parseCount(r.fields.votes_against||'0'),abstentions=parseCount(r.fields.abstentions||'0');
  const actionTitle=text(r.fields.action_title,240),actionDetails=text(r.fields.action_details,2000),ownerId=r.fields.action_owner_id?idParam(r.fields.action_owner_id):null,due=optionalDate(r.fields.action_due_on,'Action due date');
  if(!title||!motion||!evidence||votesFor===null||votesAgainst===null||abstentions===null||[votesFor,votesAgainst,abstentions].some(x=>x>10000))throw new UserError('Complete the resolution, evidence reference and valid vote counts.');
  if(!one(db,'SELECT id FROM committee_meetings WHERE id=?',meetingId))throw new UserError('Choose a meeting.');
  if(agendaId&&!one(db,'SELECT id FROM meeting_agenda_items WHERE id=? AND meeting_id=?',agendaId,meetingId))throw new UserError('Agenda item must belong to the selected meeting.');
  const attendees=many(db,"SELECT user_id FROM meeting_attendance WHERE meeting_id=? AND attendance_status IN ('PRESENT','ONLINE')",meetingId);
  const attendeeIds=new Set(attendees.map(x=>x.user_id));
  const meeting=one(db,'SELECT quorum_required FROM committee_meetings WHERE id=?',meetingId);
  if(!['VOTE','DEFERRED'].includes(decisionType))throw new UserError('Choose a valid decision type.');
  if(decisionType==='VOTE'){
    if(!proposer||!seconder||proposer===seconder)throw new UserError('Formal voting requires different proposer and seconder.');
    if(!attendeeIds.has(proposer)||!attendeeIds.has(seconder))throw new UserError('The proposer and seconder must both be recorded as present or online.');
    if(!meeting.quorum_required)throw new UserError('Set the quorum threshold and source reference before recording a vote.');
    if(attendees.length<meeting.quorum_required)throw new UserError('Quorum is not reached. Record a deferred disposition instead of a vote.');
    if(votesFor+votesAgainst+abstentions>attendees.length||votesFor+votesAgainst+abstentions===0)throw new UserError('Vote counts must be non-zero and cannot exceed recorded attendees.');
  }else if(votesFor!==0||votesAgainst!==0||abstentions!==0){
    throw new UserError('A deferred disposition must not contain vote counts.');
  }
  if(actionTitle&&(!actionDetails||!ownerId||!due))throw new UserError('A follow-up action needs details, an accountable officer and a due date.');
  if(ownerId&&!one(db,"SELECT id,name FROM users WHERE id=? AND active=1 AND role!='MEMBER'",ownerId))throw new UserError('Choose an active committee officer for the follow-up action.');
  const outcome=decisionType==='DEFERRED'?'DEFERRED':votesFor>votesAgainst?'PASSED':'REJECTED';
  transaction(db,()=>{
    const n=nextCounter(db,'meeting_resolution'),ref=resolutionRef(n),now=new Date().toISOString();
    const saved=run(db,`INSERT INTO meeting_resolutions(resolution_no,meeting_id,agenda_item_id,title,motion_text,proposer_user_id,seconder_user_id,votes_for,votes_against,abstentions,outcome,evidence_reference,recorded_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,ref,meetingId,agendaId,title,motion,proposer,seconder,votesFor,votesAgainst,abstentions,outcome,evidence,r.user.id,now);
    if(actionTitle){
      const owner=one(db,'SELECT name FROM users WHERE id=?',ownerId);
      run(db,`INSERT INTO committee_actions(meeting_id,title,details,assigned_to,assignee_user_id,resolution_id,due_on,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)`,meetingId,actionTitle,actionDetails,owner.name,ownerId,saved.lastId,due,r.user.id,now,now);
    }
    appendAudit(db,{actorId:r.user.id,action:'MEETING_RESOLUTION_RECORDED',entity:'meeting_resolutions',entityId:saved.lastId,payload:{resolution_no:ref,meeting_id:meetingId,outcome,votes_for:votesFor,votes_against:votesAgainst,abstentions,follow_up_action:Boolean(actionTitle)}});
  });
  flashRedirect(r,'/admin/governance','ok','Resolution and voting result recorded with an evidence reference.');
}

export function governanceRoutes(router){
  router.get('/admin/governance',governancePage)
    .post('/admin/governance/meeting-settings',saveMeetingSettings,{back:'/admin/governance'})
    .post('/admin/governance/agenda',addAgendaItem,{back:'/admin/governance'})
    .post('/admin/governance/agenda/:id',updateAgendaItem,{back:'/admin/governance'})
    .post('/admin/governance/attendance',saveAttendance,{back:'/admin/governance'})
    .post('/admin/governance/attendance/:id',saveAttendance,{back:'/admin/governance'})
    .post('/admin/governance/resolutions',createResolution,{back:'/admin/governance'});
}
