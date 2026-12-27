import sys,importlib,cv2
import eng
n=int(sys.argv[1]); eng.load(f'e{n:02d}'); eng.draw_setup(); b=eng.BIG[0]; f=eng.frame(b[0]+1.2)
cv2.imwrite(f'/home/claude/sooho-program-list/solo9/solo-{n}.jpg',cv2.resize(f[:,:,:3],(640,360),interpolation=cv2.INTER_AREA),[1,86])
