"""Export the exercise inventory and remaining media gaps without saving journal data."""
import csv
from datetime import date
import json
from pathlib import Path
from urllib.request import urlopen
import sys


def export(items, folder):
    folder.mkdir(parents=True, exist_ok=True)
    fields = ['动作编号','UUID','中文动作','英文动作','部位','器械','本地目录编号','在线目录编号',
              '视频状态','同动作参考编号','视频链接','图解数量','有肌肉图','有中文提示或说明']
    rows = []
    for x in items:
        status = ('个人上传' if x.get('custom') else '同动作参考' if x.get('videoRef') else
                  '内置示范' if x['hasVideo'] else '暂无视频')
        rows.append([x['id'], x['uuid'], x['name'], x['en'], x['part'], '、'.join(x['equipment']),
                     x['localId'], x['officialId'], status, x.get('videoRef',''),
                     '' if x.get('custom') else x.get('source',''), len(x['images']),
                     '是' if x['muscles'] or x['secondary'] else '否', '是' if x['cue'] or x['zhText'] else '否'])
    for filename, selected in [('exercises', rows), ('missing-video', [r for r in rows if r[8]=='暂无视频'])]:
        with (folder / (filename+'.csv')).open('w',newline='',encoding='utf-8-sig') as stream:
            writer=csv.writer(stream)
            writer.writerow(fields)
            for row in selected:
                writer.writerow(["'"+v if isinstance(v,str) and v.startswith(('=','+','@','-')) else v for v in row])
        print(filename, len(selected))
    for key in ('localId','officialId','id'):
        subset=[i for i in items if i.get(key)]
        print(key, len(subset), 'with video', sum(x['hasVideo'] for x in subset))


if __name__=='__main__':
    if len(sys.argv)>1:
        records=json.loads(Path(sys.argv[1]).read_text())
    else:
        records=json.load(urlopen('http://127.0.0.1:8090/api/exercises'))['exercises']
    export(records,Path('output') / ('library-'+date.today().isoformat()))
