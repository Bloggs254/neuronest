const box = document.querySelector('.nn-plan');
if(box){
 box.hidden=false;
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
