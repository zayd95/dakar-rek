import os; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../..'))
import sys; from throw import *
P=json.load(open(sys.argv[1])); m,A,B=hip(P); f=run(m,A,B,T+2.8,hook=A.hook,fps=60); land=next(i for i,x in enumerate(f) if i>(T+.9)*60 and x[1][ORDER.index('chest')][1]<.26)/60; print('land',land-T); bake(f,ROOT+'/public/assets/wrestlers/pair_hip.json',60,dict(go=T,land=land))
