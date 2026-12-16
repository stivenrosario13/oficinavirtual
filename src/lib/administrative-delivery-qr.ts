export function administrativePickupCode(raw:string,expectedNumber?:string):string {
 let text=raw.trim().replace(/^['"]+|['"]+$/g,'');
 for(let pass=0;pass<2;pass++){
  try{
   const decoded=decodeURIComponent(text);
   if(decoded===text)break;
   text=decoded;
  }catch{break;}
 }
 text=text.replace(/[\r\n\t]/g,'');
 if(/^[a-f0-9]{48}$/i.test(text))return text;
 try{
  const url=new URL(text);
  if(url.protocol==='http:'||url.protocol==='https:'){
   text=url.pathname.includes('/api/institutional-documents/')?url.pathname:url.searchParams.get('equipment')||text;
  }
 }catch{ /* Keyboard scanners can emit URL separators as punctuation. */ }
 const token=text.match(/(?:^|[^a-z0-9])api[^a-z0-9]+institutional[^a-z0-9]+documents[^a-z0-9]+verify[^a-z0-9]+([a-f0-9]{48})$/i);
 if(token)return token[1];
 const number=text.replace(/^REAL-MNT\|/i,'').replace(/^.*\bapi[^a-z0-9]+institutional[^a-z0-9]+documents[^a-z0-9]+lookup[^a-z0-9]+/i,'').replaceAll("'",'-');
 if(expectedNumber&&number.toUpperCase()===expectedNumber.toUpperCase())return expectedNumber;
 return /^SOL-ADM-\d{14}-[a-f0-9]{8}$/i.test(number)?number.toUpperCase():'';
}
