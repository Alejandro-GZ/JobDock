export function linearTicks(domain:readonly[number,number],count=5){
  if(count<=1||domain[0]===domain[1])return[domain[0]];
  const span=domain[1]-domain[0];
  return Array.from({length:count},(_,index)=>domain[0]+span*index/(count-1));
}

export function axisTitle(label:string|undefined,unit:string|undefined,fallback="Value"){
  const name=label||fallback;
  return unit?`${name} (${unit})`:name;
}
