export const SPOT=[0,0,0];const at=(o)=>({cls:'soldier',yaw:0,pitch:45,len:70,own:true,keys:[],...o}),U=[-2113.33,8458.05,1093.16];
export const CASES=[
 at({n:'735 -784',pos:U,vel:[0,735],vz:-784}),at({n:'1050 -230',pos:U,vel:[0,1050],vz:-230}),
 ...[[-1400,-900],[-1300,-900],[-1200,-900],[-1350,-300],[-1250,-1500]].map(([x,z])=>at({n:`straight down at ${x} ${z}`,pos:[x,8400,900],vel:[0,1],vz:z})),
 at({n:'-1400, crouched',pos:[-1400,8400,900],vel:[0,1],vz:-900,keys:[[1,60,4]]}),
 at({n:'-1400, jump',pos:[-1400,8400,900],vel:[0,1],vz:-900,keys:[[24,28,2]]}),
 at({n:'-1300, rocket at the slope',pos:[-1300,8400,900],pitch:80,vel:[0,1],vz:-900,keys:[[18,21,1]]}),
 at({n:'moving on: 500 -900',pos:[-1700,8400,900],vel:[0,500],vz:-900}),
];
