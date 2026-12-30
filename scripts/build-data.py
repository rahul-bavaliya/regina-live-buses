"""Builds data/network.json, data/timetable.json and data/streets.json.
Usage: python3 scripts/build-data.py <folder holding the prepared Open Regina files>
Transit data: City of Regina (Open Government Licence). Streets: OpenStreetMap contributors (ODbL)."""
import json,re,sys,math,glob,os
R=sys.argv[1].rstrip('/')+'/'; M=R+'src/models/data/'
out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data')
def rdp(p,eps):
    if len(p)<3: return p
    (y0,x0),(y1,x1)=p[0],p[-1]; k=.637
    dx,dy=(x1-x0)*k,y1-y0; L=math.hypot(dx,dy); best=0;bi=0
    for i in range(1,len(p)-1):
        ax,ay=(p[i][1]-x0)*k,p[i][0]-y0
        d=abs(ax*dy-ay*dx)/L if L else math.hypot(ax,ay)
        if d>best: best,bi=d,i
    return rdp(p[:bi+1],eps)[:-1]+rdp(p[bi:],eps) if best>eps else [p[0],p[-1]]
def enc(p):
    r=[];a=b=0
    for y,x in p:
        Y,X=round(y*1e5),round(x*1e5); r+=[Y-a,X-b]; a,b=Y,X
    return r
s=open(M+'transitStops.ts').read()
stops={m[0]:[m[1].strip(),float(m[2]),float(m[3])] for m in re.findall(r'"STOP_ID": "(\w+)",\s*"STOP_NAME": "(.*?)",\s*"LAT": "([\d.]+)",\s*"LON": "(-[\d.]+)"',s)}
sr=json.load(open(M+'gtfsStopRoutes.json')); seq=json.load(open(M+'gtfsStopSequences.json')); shp=json.load(open(M+'gtfsDirectionalShapes.json'))
col={m[0]:(m[1],m[2]) for m in re.findall(r'route_id: (\d+),.*?name: "(.*?)",\s*colour: "(#\w+)"',open(M+'transitColors.ts').read(),re.S)}
names=dict((b,a) for a,b in re.findall(r'"ROUTE_NAME": "(.*?)",\s*"ROUTE_NUM": "(\d+)"',open(M+'transitRoutes.ts').read()))
sch=json.load(open(M+'gtfsSchedule.json'))
routes={}
for r in sorted(seq,key=int):
    routes[r]={'name':col.get(r,(names.get(r,''),''))[0].replace('\\/','/'),'colour':col.get(r,('','#888888'))[1],'dirs':{k:{'path':enc(rdp([tuple(q) for q in shp[r][k]],.00004)),'stops':seq[r][k]} for k in seq[r]}}
json.dump({'start':sch['start'],'end':sch['end'],'exceptions':{e['date']:e['service'] for e in sch['exceptions']},'stops':{k:v+[sorted(sr[k],key=int)] for k,v in stops.items() if k in sr},'routes':routes},open(out+'/network.json','w'),separators=(',',':'))
json.dump({r:json.load(open(f'{R}public/timetables/{r}.json'))['directions'] for r in seq if os.path.exists(f'{R}public/timetables/{r}.json')},open(out+'/timetable.json','w'),separators=(',',':'))
g=json.load(open(R+'data/walk-graph.json')); N=g['nodes']
def pt(i): return (N[2*i]/1e5,N[2*i+1]/1e5)
def strokes(edges,minlen):
    """Join edges into long streets by always taking the straightest way on at each junction."""
    P=[];at={}
    for e in edges:
        q=[pt(e[0])]+[(e[i]/1e5,e[i+1]/1e5) for i in range(4,len(e),2)]+[pt(e[1])]
        at.setdefault(e[0],[]).append((len(P),0)); at.setdefault(e[1],[]).append((len(P),1)); P.append((e[0],e[1],q,e[2]/10))
    used=set();out=[]
    def ang(a,b): return math.atan2((b[1]-a[1])*.637,b[0]-a[0])
    def grow(node,line,L):
        while 1:
            h=ang(line[-2],line[-1]);best=.45;pick=None
            for j,end in at[node]:
                if j in used: continue
                q=P[j][2] if end==0 else P[j][2][::-1]
                t=abs((ang(q[0],q[1])-h+math.pi)%(2*math.pi)-math.pi)
                if t<best: best,pick=t,(j,end,q)
            if not pick: return L
            j,end,q=pick; used.add(j); line+=q[1:]; L+=P[j][3]; node=P[j][1-end]
    for j in sorted(range(len(P)),key=lambda j:-P[j][3]):
        if j in used: continue
        used.add(j); a,b,q,L=P[j]; line=list(q); L=grow(b,line,L); line.reverse(); L=grow(a,line,L)
        if L>minlen: out.append(line)
    return out
maj=strokes([e for e in g['edges'] if e[3] in(130,200,300)],60)
mino=strokes([e for e in g['edges'] if e[3]==100],170)
json.dump({'major':[enc(rdp(p,.00005)) for p in maj],'minor':[enc(rdp(p,.00007)) for p in mino]},open(out+'/streets.json','w'),separators=(',',':'))
print(len(stops),'stops',len(routes),'routes',len(maj),'main streets',len(mino),'streets')
