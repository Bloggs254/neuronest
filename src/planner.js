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
