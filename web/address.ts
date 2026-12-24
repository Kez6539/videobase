export const steps=[['creative','01','Ideas & service'],['reference','02','The reference'],['voice','03','Voice & script'],['edit','04','The pacing study'],['review','05','Review & credits']] as const;

export const address=(project:string,step:string):string=>`#${project}/${step}`;

// An address with no step, or one the workbench does not have, opens the first step.
export function readAddress(hash:string):{project:string;step:string}{
  const [project='',step='']=hash.replace(/^#/,'').split('/');
  return {project,step:steps.some(([id])=>id===step)?step:steps[0][0]};
}
