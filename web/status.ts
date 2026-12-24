import {rejectionReason} from '../src/creative.ts';
import {reviewStatus,type Project} from '../src/project.ts';

export async function projectStatus(p:Project):Promise<{label:string;reason?:string}>{
  if(p.status==='rejected')return {label:'Rejected',reason:rejectionReason(p)};
  if(await reviewStatus(p,'final')==='approved')return {label:'Approved'};
  if(p.status==='approved')return {label:'Approval not current',reason:'The project file says approved, but there is no current final approval of these exact files.'};
  return {label:p.status==='in-review'?'In review':'In development'};
}
