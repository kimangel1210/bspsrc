// Throws models in the physics engine of Valve's public TF2 dedicated server (depot 232256, anonymous: bin/linux64/{vphysics_srv,libtier0_srv,libvstdlib_srv}.so),
// through the public headers of the Source SDK 2013 (src/public, src/common), as the game sets its world up (physics.cpp). It only runs it and measures.
// None of those files belongs in this repository. Build: g++ -std=c++17 -O1 -w -fpermissive -DPOSIX -DLINUX -D_LINUX -DGNUC -DCOMPILER_GCC -DPLATFORM_64BITS
//   -DNDEBUG -D_GLIBCXX_USE_CXX11_ABI=0 -DNO_MALLOC_OVERRIDE -I<sdk>/public -I<sdk>/public/tier0 -I<sdk>/public/tier1 -I<sdk>/common physprobe.cpp -o probe
//   -L<bin> -l:libtier0_srv.so -l:libvstdlib_srv.so -ldl -Wl,-rpath,<bin>      Run: LD_LIBRARY_PATH=<bin> ./probe <folder with dep/ of tfserver.mjs>
// A line of stdin: model surface  x y z  pitch yaw roll  velocity(3)  spin(3, given twice as the game does)  ticks.  G=0 turns gravity off.
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string>
#include "tier0/platform.h"
#include "mathlib/vector.h"
#include "mathlib/vector4d.h"
#include "mathlib/mathlib.h"
#include "vcollide.h"
#include "vphysics_interface.h"
#include "vcollide_parse.h"
#include "vphysics/performance.h"
#include "vphysics/collision_set.h"
#include "tier1/interface.h"
#undef printf
#undef fopen
static std::string rd(const char*f){FILE*h=fopen(f,"rb");if(!h){perror(f);exit(1);}std::string s;char b[4096];size_t n;while((n=fread(b,1,4096,h))>0)s.append(b,n);fclose(h);return s;}
struct Solver:IPhysicsCollisionSolver{int ShouldCollide(IPhysicsObject*,IPhysicsObject*,void*,void*){return 1;}int ShouldSolvePenetration(IPhysicsObject*,IPhysicsObject*,void*,void*,float){return 1;}bool ShouldFreezeObject(IPhysicsObject*){return false;}int AdditionalCollisionChecksThisTick(int){return 0;}bool ShouldFreezeContacts(IPhysicsObject**,int){return false;}};
struct Keys:IVPhysicsKeyHandler{void ParseKeyValue(void*,const char*,const char*){}void SetDefaults(void*p){solid_t*s=(solid_t*)p;memset(s,0,sizeof *s);objectparams_t d={NULL,1,1,0.1f,0.1f,0.05f,"DEFAULT",NULL,0,1,true};s->params=d;}};
int main(int c,char**v){
 std::string S=v[1]; void*h=dlopen("vphysics_srv.so",RTLD_NOW|RTLD_LOCAL); if(!h){printf("%s\n",dlerror());return 1;}
 CreateInterfaceFn F=(CreateInterfaceFn)dlsym(h,"CreateInterface");
 IPhysics*P=(IPhysics*)F(VPHYSICS_INTERFACE_VERSION,0);IPhysicsCollision*C=(IPhysicsCollision*)F(VPHYSICS_COLLISION_INTERFACE_VERSION,0);IPhysicsSurfaceProps*M=(IPhysicsSurfaceProps*)F(VPHYSICS_SURFACEPROPS_INTERFACE_VERSION,0);
 printf("# %p %p %p\n",(void*)P,(void*)C,(void*)M);fflush(stdout);
 for(const char*n:{"surfaceproperties.txt","surfaceproperties_hl2.txt","surfaceproperties_tf.txt"}){std::string t=rd((S+"/dep/scripts/"+n).c_str());M->ParseSurfaceData(n,t.c_str());}
 IPhysicsEnvironment*E=P->CreateEnvironment();printf("# air density %g\n",E->GetAirDensity());
 static Solver sol;E->SetCollisionSolver(&sol);E->SetGravity(Vector(0,0,getenv("G")?-atof(getenv("G")):-800));E->SetSimulationTimestep(0.015f);physics_performanceparams_t pp;pp.Defaults();pp.maxCollisionsPerObjectPerTimestep=10;E->SetPerformanceSettings(&pp);
 // stdin: model surface  px py pz  pitch yaw roll  vx vy vz  ax ay az  ticks
 char mdl[64],surf[64];float a[12];int T,id=0;
 while(scanf("%63s %63s %f %f %f %f %f %f %f %f %f %f %f %f %d",mdl,surf,a,a+1,a+2,a+3,a+4,a+5,a+6,a+7,a+8,a+9,a+10,a+11,&T)==15){
  objectparams_t d={NULL,1,1,0.1f,0.1f,0.05f,"DEFAULT",NULL,0,1,true};
  CPhysCollide*fl=C->BBoxToCollide(Vector(-6000,-6000,-64),Vector(6000,6000,0));IPhysicsObject*W=E->CreatePolyObjectStatic(fl,M->GetSurfaceIndex(surf),Vector(0,0,0),QAngle(0,0,0),&d);
  std::string b=rd((S+"/dep/models/weapons/w_models/"+mdl+".phy").c_str());int*hd=(int*)b.data();vcollide_t vc;memset(&vc,0,sizeof vc);C->VCollideLoad(&vc,hd[2],b.data()+hd[0],(int)b.size()-hd[0]);
  solid_t so;memset(&so,0,sizeof so);so.params=d;IVPhysicsKeyParser*K=C->VPhysicsKeyParserCreate(vc.pKeyValues);while(!K->Finished()){if(!strcmp(K->GetCurrentBlockName(),"solid")){static Keys kh;K->ParseSolid(&so,&kh);so.params.enableCollisions=true;break;}K->SkipBlock();}C->VPhysicsKeyParserDestroy(K);
  IPhysicsObject*O=E->CreatePolyObject(vc.solids[0],M->GetSurfaceIndex(so.surfaceprop),Vector(a[0],a[1],a[2]),QAngle(a[3],a[4],a[5]),&so.params);O->Wake();
  if(!id){Vector in=O->GetInertia(),mc=O->GetMassCenterLocalSpace(),ar=C->CollideGetOrthographicAreas(vc.solids[0]);float l,r;O->GetDamping(&l,&r);printf("# mass %g inertia %g %g %g com %g %g %g areas %g %g %g damping %g %g surf %s drag %g %g %g\n",O->GetMass(),in.x,in.y,in.z,mc.x,mc.y,mc.z,ar.x,ar.y,ar.z,l,r,so.surfaceprop,O->CalculateLinearDrag(Vector(1,0,0)),O->CalculateLinearDrag(Vector(0,1,0)),O->CalculateLinearDrag(Vector(0,0,1)));}
  Vector vel(a[6],a[7],a[8]),av(a[9],a[10],a[11]);O->AddVelocity(&vel,&av);O->AddVelocity(NULL,&av);
  printf("@ %d %s %s\n",id++,mdl,surf);
  for(int i=0;i<=T;i++){Vector p,q,w;QAngle g;O->GetPosition(&p,&g);O->GetVelocity(&q,&w);Vector m;O->LocalToWorld(&m,O->GetMassCenterLocalSpace());printf("%d %.3f %.3f %.3f %.2f %.2f %.2f %.1f %.1f %.1f %.3f %.3f %.3f\n",i,m.x,m.y,m.z,q.x,q.y,q.z,w.x,w.y,w.z,g.x,g.y,g.z);E->Simulate(0.015f);}
  E->DestroyObject(O);E->DestroyObject(W);fflush(stdout);
 }
 fflush(stdout);_exit(0);}
