// index.html se anuvaad aur services data nikaal kar JSON banata hai
const fs=require('fs');const s=fs.readFileSync(process.argv[2],'utf8');
const grab=(name,end)=>{const i=s.indexOf('const '+name+'=');const j=s.indexOf(end,i);return s.slice(i+('const '+name+'=').length,j+end.length-1)};
const HI=eval('('+grab('HI_STATIC','\n};')+')'),EN=eval('('+grab('EN_STATIC','\n};')+')'),UR=eval('('+grab('UR_STATIC','\n};')+')');
const SV=eval(grab('SV','\n];'));const SVX=eval(grab('SVX','\n];'));
SV.forEach((x,i)=>Object.assign(x,SVX[i]));
fs.writeFileSync(process.argv[3],JSON.stringify({KEYS:Object.keys(HI),HI,EN,UR,SV},null,0));
console.log('keys',Object.keys(HI).length,'sv',SV.length);
