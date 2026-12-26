import sys,json,time; from throw import *
P=json.loads(sys.argv[1]) if len(sys.argv)>1 else {}
if 'file' in P: P=json.load(open(P['file']))
m,A,B=hip(P); f=run(m,A,B,4.4,hook=A.hook); g=f[int((T+.3)*30):]; print('deep',A.deep)
draw(g,'/home/claude/shots/h1.jpg',every=2,cols=8,view=(1.2,.15),size=(245,240)); draw(g,'/home/claude/shots/h2.jpg',every=2,cols=8,view=(-.35,.2),size=(245,240))
