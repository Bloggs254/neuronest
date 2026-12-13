const packages = [
  ['Foundation',35000,'7–10',5,'Core pages, mobile layout, tap-to-call and WhatsApp links.'],
  ['Business',65000,'10–15',10,'Service pages, copy for three pages and a tested booking or quote form.'],
  ['Trade',95000,'15–20',15,'Branch or catalogue pages with up to 50 products. Checkout is excluded.']
];
const discovery = {
  assistant:['AI assistant','Identify the ten most common customer questions and approved answers.','Which requests must go to a person?','Test correct answers, unknown questions and staff handoff with sample conversations.'],
  system:['Business system','Map one transaction from entry to reconciliation with the person doing the work.','Which existing records, permissions and offline steps must be preserved?','Use sample records to check balances, duplicate entries and recovery after a failed sync.'],
  unsure:['Discovery','Observe one example of the current process.','Which step costs the most time or loses the most enquiries?','Agree on a measurable outcome before choosing a solution.']
};
export function scope(d) {
  const questions=[];
  const sections=[['Project',d.client.trim()||'New enquiry'],['Business need',d.need.trim()||'To clarify']];
  if(!d.need.trim()) questions.push('What happens today and what should change?');
  if(d.target.trim()) sections.push(['Success measure',d.target.trim()]);
  else questions.push('How will the client know the project worked?');
  let title, amount, days;
  if(d.service==='web'){
    const pages=Number(d.pages), items=Number(d.items);
    const valid=Number.isInteger(pages)&&pages>0&&Number.isInteger(items)&&items>=0&&d.items!=='';
    const custom=d.custom||pages>15||items>50;
    if(!valid) questions.push('Confirm page and product counts. Use zero for no catalogue.');
    if(custom) questions.push('Which custom features, integrations and additional content need separate costing?');
    sections.push(['Website requirements',[
      (d.pages||'Unconfirmed')+' pages',(d.items||'Unconfirmed')+' catalogue items',
      d.form&&'Booking or quote form', d.custom&&'Custom functionality'
    ].filter(Boolean).join(' · ')]);
    const tier=items>0||pages>10?2:d.form||pages>5?1:0;
    if(valid&&!custom&&!(tier===2&&d.form)){
      const [name,price,time,,detail]=packages[tier];
      title=name;amount=price;days=time;
      sections.push(['Proposed work',detail],['Acceptance check','Check each page on a phone and desktop. Verify every contact link.'+
        (d.form?' Confirm a test enquiry reaches the agreed inbox.':'')+
        (items?' Compare the published catalogue against the approved product list.':'')]);
      questions.push('Who will provide the copy, images, domain access and final sign-off?');
    }else{
      title='Scope review';
      if(tier===2&&d.form) questions.push('Confirm whether a form can be included with Trade and at what cost.');
    }
  }else{
    const [name,step,question,check]=discovery[d.service];
    title=name;
    sections.push(['First working session',step],['Acceptance check',check]);
    questions.push(question);
  }
  if(d.budget!==''&&amount&&Number(d.budget)<amount) questions.push('The budget is below the indicative fee. Which deliverables can wait?');
  if(d.budget==='') questions.push('What budget has been approved?');
  if(d.deadline.trim()) sections.push(['Requested timing',d.deadline.trim()+' (unconfirmed)']);
  else questions.push('Is there a fixed launch date?');
  sections.push(['Questions for the client',questions.map(q=>'• '+q).join('\n')]);
  const estimate=amount?'KES '+amount.toLocaleString('en-KE')+' · '+days+' working days after assets arrive':'Estimate pending discovery';
  const note=amount?'Indicative only. Domain and business email are separate. Confirm scope and fees in writing.':'Agree on scope before committing to price or timing.';
  return {title,estimate,sections,note,amount};
}

const anchor=document.querySelector('.contact-statement');
if(anchor){
 const box=document.createElement('details');
 box.className='nn-plan';
 box.innerHTML=`<summary>Plan my project</summary>
 <p>Prepare a message here, then copy it to your preferred contact channel. Leave out personal details. Nothing is sent or saved by this planner.</p>
 <label>Service<select name="service"><option value="unsure">Help me decide</option><option value="web">Website</option><option value="system">Business system</option><option value="assistant">AI assistant</option></select></label>
 <label>What needs to change?<textarea name="need" maxlength="800" rows="3"></textarea></label>
 <label>What would success look like?<input name="target" maxlength="180"></label>
 <label>Preferred timing<input name="deadline" maxlength="100"></label>
 <div hidden>
 <label>Number of pages<input name="pages" type="number" min="1"></label>
 <label>Catalogue items<input name="items" type="number" min="0" value="0"></label>
 <label><input name="form" type="checkbox"> Booking or quote form</label>
 <label><input name="custom" type="checkbox"> Checkout, integrations or custom features</label></div>
 <label>Enquiry preview<textarea readonly rows="8"></textarea></label>
 <button type="button">Copy enquiry</button> <small role="status"></small>`;
 anchor.before(box);
 const preview=box.querySelector('[readonly]'),feedback=box.querySelector('small');
 function render(){
  const data={budget:'',client:''};
  box.querySelectorAll('[name]').forEach(el=>data[el.name]=el.type==='checkbox'?el.checked:el.value);
  box.querySelector('div').hidden=data.service!=='web';
  const brief=scope(data);
  const requirements=brief.sections.find(([k])=>k==='Website requirements');
  preview.value=['Hello NeuroNest,',box.querySelector('option:checked').textContent,data.need.trim(),
    data.target.trim()&&'Goal — '+data.target.trim(),requirements?.[1],data.deadline.trim()&&'Preferred timing — '+data.deadline.trim(),
    brief.estimate.startsWith('KES')?'Indicative '+brief.title+' package · '+brief.estimate+'\n'+brief.note:'Please help me confirm the scope and estimate.'].filter(Boolean).join('\n');
  feedback.textContent='';
 }
 box.addEventListener('input',render);
 box.querySelector('button').onclick=async()=>{
  const text=preview.value;
  try{await navigator.clipboard.writeText(text);if(text===preview.value)feedback.textContent='Copied. Paste it into your message.'}
  catch{preview.focus();preview.select();feedback.textContent='Select and copy the text manually.'}
 };
 window.addEventListener('pagehide',()=>{box.querySelectorAll('[name]').forEach(el=>{el.checked=false;el.value=el.name==='service'?'unsure':el.name==='items'?'0':''});render()});
 render();
}
