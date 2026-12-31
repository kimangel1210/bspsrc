import sys
from PIL import Image
n=sys.argv[2:];o=Image.new('RGB',(1200,226*((len(n)+2)//3)))
for i,x in enumerate(n):
  try: o.paste(Image.open(__import__('os').environ['OUT']+'/'+x+'.png').convert('RGB').resize((398,224)),((i%3)*400,(i//3)*226))
  except Exception as e: print(e)
o.save(__import__('os').environ['OUT']+'/'+sys.argv[1])
