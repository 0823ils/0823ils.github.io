# 女の子。体、髪、服を寸法で作ってから、特徴を足す
b=body('ユイ','female')
iris(b,'#3f8f6a',color2='#b6e08a')
m=marks(b); w=m['waist'][2]; n=m['neck'][2]
hair('髪',b,hairdo(b,back=.5,front=.15,volume=.6,wave=.006),color='#e9bd63',tip='#f3d28a')
wrap('くつした',b,'legs feet','#2a2d3a',gap=.003,leg=(.62,9))
garment('ブラウス',b,'#ffffff',bottom=w-.08,sleeve=.34,neck=(.045,.06),ease=.012,cuff=(.03,'#38508c'))
garment('スカート',b,'#38508c',top=w+.004,bottom=w-.30,ease=[(w,.004),(w-.15,.045),(w-.30,.085)],pleats=20,sharp=1,waist=(.036,'#2c3f70'))
shoe('くつ',b,toon('#4a2c20','leather'))
# 首もとのリボン
z=n-.10; y=skin(b,0,z,.010)[1]
sheet('リボン',[[(.004,y,z+.010),(.032,y-.014,z+.030),(.064,y-.004,z+.036)],[(.004,y-.008,z),(.034,y-.030,z),(.070,y-.014,z)],[(.004,y,z-.010),(.032,y-.014,z-.026),(.062,y-.004,z-.032)]],'#d2475a',sym=True,bone='upperChest')
attach(ball('結び目',(.011,.009,.012),(0,y-.006,z-.012),toon('#b83a4c')),'upperChest')
pose(b,'wave',look=(-4,2))
express(b,'smile')
gait(b,'歩く',speed=1.2); gait(b,'走る',speed=4)   # 動き。上のボタンで再生
