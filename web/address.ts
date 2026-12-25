import {stages,type Stage} from '../src/project.ts';

export const steps=[['creative','01','Ideas & service'],['reference','02','The reference'],['voice','03','Voice & script'],['edit','04','The pacing study'],['review','05','Review & credits']] as const;

export const address=(project:string,step:string,stage?:Stage):string=>`#${project}/${step}${stage?'/'+stage:''}`;

// An address with no step, or one the workbench does not have, opens the first step. Only the review step has stages.
export function readAddress(hash:string):{project:string;step:string;stage?:Stage}{
  const [project='',step='',part='']=hash.replace(/^#/,'').split('/'),stage=step==='review'?stages.find(s=>s===part):undefined;
  return {project,step:steps.some(([id])=>id===step)?step:steps[0][0],...(stage?{stage}:{})};
}
