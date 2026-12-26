// The native MJCF 'down' camera sits in the nadir frame. A Three.js camera
// also looks along local -Z with +Y at the top of the image.
export function setDownCamera(camera,body,offset,stabilized) {
  camera.position.fromArray(offset).applyQuaternion(body.quaternion).add(body.position);
  if(stabilized)camera.quaternion.identity();
  else camera.quaternion.copy(body.quaternion);
  camera.updateMatrixWorld();
}
