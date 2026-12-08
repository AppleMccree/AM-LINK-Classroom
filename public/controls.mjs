// Keep native values/events as the data interface; theme the visible picker.
export function initSelects(){
 const closeAll=except=>{for(const control of document.querySelectorAll('.select-control'))if(control!==except){control.querySelector('.select-menu').hidden=true;control.querySelector('.select-trigger').setAttribute('aria-expanded','false');}};
 for(const select of document.querySelectorAll('select:not([data-native])')){
  const control=document.createElement('div');control.className='select-control';select.before(control);control.append(select);select.classList.add('native-select');select.tabIndex=-1;select.setAttribute('aria-hidden','true');
  const trigger=document.createElement('button');trigger.type='button';trigger.className='select-trigger';trigger.id=select.id+'Trigger';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',select.getAttribute('aria-label')||select.closest('label')?.querySelector('span')?.textContent||'选择');
  const menu=document.createElement('div');menu.className='select-menu';menu.id=select.id+'Menu';menu.setAttribute('role','listbox');menu.setAttribute('aria-label',trigger.getAttribute('aria-label'));menu.hidden=true;trigger.setAttribute('aria-controls',menu.id);control.append(trigger,menu);
  const buttons=[];const refresh=()=>{trigger.textContent=select.selectedOptions[0]?.textContent||'';trigger.disabled=select.disabled;for(const [i,b]of buttons.entries())b.setAttribute('aria-selected',String(select.options[i].selected));};
  const close=()=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');};
  const open=(offset=0)=>{closeAll(control);menu.hidden=false;trigger.setAttribute('aria-expanded','true');buttons[Math.max(0,Math.min(buttons.length-1,select.selectedIndex+offset))]?.focus();};
  for(const [i,option]of [...select.options].entries()){
   const button=document.createElement('button');button.type='button';button.className='select-option';button.textContent=option.textContent;button.setAttribute('role','option');button.tabIndex=-1;button.disabled=option.disabled;menu.append(button);buttons.push(button);
   button.onclick=e=>{e.preventDefault();select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));refresh();close();trigger.focus();};
   button.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}else if(e.key==='Home'||e.key==='End'){e.preventDefault();buttons[e.key==='Home'?0:buttons.length-1].focus();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();trigger.focus();}else if(e.key==='Tab')close();};
  }
  trigger.onclick=e=>{e.preventDefault();if(menu.hidden)open();else close();};
  trigger.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open(e.key==='ArrowDown'?1:-1);}else if(e.key==='Escape')close();};
  select.addEventListener('change',refresh);refresh();
 }
 addEventListener('click',e=>{if(!e.target.closest('.select-control'))closeAll();});
}
