// Dates, moon and birth numbers. Used by the site, the quiz and the server.
const {key,parse,moonOf,digs,birth}=(()=>{
const key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,parse=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s||'');return m&&+m[1]>=1900?new Date(+m[1],m[2]-1,+m[3],12):null};
// Moon: approximate longitudes of the Sun and Moon
const mod=x=>(x%360+360)%360,S=x=>Math.sin(x*Math.PI/180);
const sky=t=>{const d=t/864e5+2440587.5-2451545,M=357.529+.98560028*d,sun=280.459+.98564736*d+1.915*S(M)+.02*S(2*M),L=218.316+13.176396*d,A=134.963+13.064993*d,F=93.272+13.22935*d,D=297.85+12.190749*d;
const lon=L+6.289*S(A)+1.274*S(2*D-A)+.658*S(2*D)+.214*S(2*A)-.186*S(M)-.114*S(2*F);return{lon:mod(lon),e:mod(lon-sun)}};
const moonOf=d=>{const y=d.getFullYear(),m=d.getMonth(),n=d.getDate(),s=sky(+new Date(y,m,n)),x=sky(+new Date(y,m,n+1)),h=sky(+new Date(y,m,n,12)),q0=Math.floor(s.e/90),q1=Math.floor(x.e/90),hit=q0!=q1;
return{...h,hit,i:hit?q1*2:Math.floor(h.e/90)*2+1,lit:Math.round((1-Math.cos(h.e*Math.PI/180))*50),sign:SIGNS[(Math.floor(h.lon/30)+3)%12][0]}};
const digs=s=>[...String(s)].reduce((a,x)=>a+ +x,0),CUT=[20,19,21,20,21,21,23,23,23,23,22,22];
const birth=d=>{const m=d.getMonth(),day=d.getDate(),si=day>=CUT[m]?(m+1)%12:m,all=digs(key(d).replace(/-/g,''));let n=all;while(n>9&&n!=11&&n!=22)n=digs(n);let ar=all;while(ar>22)ar=digs(ar);
let y=digs(`${day}${m+1}${new Date().getFullYear()}`);while(y>9)y=digs(y);return{s:SIGNS[si],n,ar:ar%22,y,m:moonOf(d)}};
return{key,parse,moonOf,digs,birth}})();
