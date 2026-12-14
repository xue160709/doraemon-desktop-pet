// Angles are local XYZ rotations in degrees. The sleeves are skinned midway
// between the lifted and lowered positions so both silhouettes retain volume.
export const rest={UpperArm_L:[0,-5,-36],UpperArm_R:[0,5,36]}
export const poses=[
  ['招手',{...rest,UpperArm_R:[1,-1,-50]}],
  ['站立',rest],
  ['欢呼',{Head:[-7,0,2],UpperArm_L:[-4,0,43],UpperArm_R:[-4,0,-43],Forearm_L:[-4,0,6],Forearm_R:[-4,0,-6]}],
  ['迈步',{Head:[0,-11,3],Spine:[4,9,0],Thigh_R:[-31,0,-4],Shin_R:[10,0,0],Foot_R:[15,0,0],UpperArm_L:[-30,-8,-35],UpperArm_R:[19,-15,37],Forearm_L:[-12,0,0]}]
]
