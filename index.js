import * as THREE from "./vendor/three.module.js";
import { makeNoise4D } from "./vendor/open-simplex-noise.mjs";

//VARIABLES
const sizes = {
  width: window.innerWidth,
  height: window.innerHeight,
};
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
const white = 0xffffff;
const black = 0x000000;
const yellow = 0xffc800;
const red = 0x0000ff;
const purple = 0x0000ff;
const green = 0x03fc2c;
const blue = 0x031cfc;
const cyan = 0x03d3fc;
const pink = 0x031cfc;
const lightYellow = 0x031cfc;


//SCENE
const scene = new THREE.Scene();
scene.background = new THREE.Color(black);
scene.fog = new THREE.Fog(black, 4, 6);
// const gridHelper = new THREE.GridHelper(200, 50);
// scene.add(gridHelper)

//LIGHT SCENE1
let lightTopColor = new THREE.Color(yellow);
let lightBackColor = new THREE.Color(red);
let fillLightColor = new THREE.Color(purple);

const lightTop = new THREE.PointLight(lightTopColor, 10);
lightTop.position.set(5, 5, 2);
lightTop.castShadow = true;
lightTop.shadow.mapSize.width = lightTop.shadow.mapSize.height = 10000;
lightTop.penumbra = 0.5;

const lightBack = new THREE.SpotLight(lightBackColor, 2);
lightBack.position.set(0, -3, -1);

const fillLight = new THREE.PointLight(fillLightColor, 1.5);
fillLight.position.set(1, 1, 1);

scene.add(lightTop, lightBack, fillLight);

//LIGHT SCENE2
const targetScene2 = new THREE.Object3D();
targetScene2.position.set(0, -10, 0);
scene.add(targetScene2);

const lightRight = new THREE.SpotLight(pink, 1);
lightRight.position.set(8, 0, 0);
lightRight.target = targetScene2;

const lightLeft = new THREE.SpotLight(pink, 1);
lightLeft.position.set(-8, 0, 0);
lightLeft.target = targetScene2;

const lightMidSpot = new THREE.SpotLight(lightYellow, 2);
lightMidSpot.position.set(0, -5, 20);
lightMidSpot.target = targetScene2;

const lightMidPoint = new THREE.PointLight(lightYellow, 0.05);
lightMidPoint.position.set(0, 0, -23);

scene.add(lightRight,lightLeft, lightMidSpot, lightMidPoint);


//CAMERA  scene1(-0.3, 0, 5)   scene2(0, -4.5, 10)
let updateCamPos = new THREE.Vector3(-0.3, 0, 5);
const camera = new THREE.PerspectiveCamera(25, sizes.width / sizes.height, 1, 500);
camera.position.set(-0.3, 0, 5);
scene.add(camera);

//RENDERER
//Some privacy settings and remote desktops cannot create WebGL. Project the
//same Three.js meshes to a 2D canvas there instead of hiding the scene.
function createCanvas3DRenderer(targetCanvas) {
  const context = targetCanvas.getContext("2d");
  if (!context) {
    return null;
  }
  const flagImage = new Image();
  flagImage.src = "./images/Flag_of_India.png";
  let pixelRatio = 1;
  let lastRenderTime = -Infinity;
  let contactBlend = 0;
  let width = sizes.width;
  let height = sizes.height;
  const point = new THREE.Vector3();
  const worldCenter = new THREE.Vector3();
  const viewCenter = new THREE.Vector3();
  const projectedCenter = new THREE.Vector3();
  const cameraInverse = new THREE.Matrix4();
  const projectedVertices = [];
  const visibleMeshes = [];
  let focalLength = 1;

  function projectMesh(mesh) {
    const positions = mesh.geometry.attributes.position;
    while (projectedVertices.length < positions.count) {
      projectedVertices.push(new THREE.Vector3());
    }
    for (let index = 0; index < positions.count; index++) {
      point.fromBufferAttribute(positions, index)
        .applyMatrix4(mesh.matrixWorld)
        .applyMatrix4(cameraInverse);
      const vertex = projectedVertices[index];
      const scale = focalLength / Math.max(0.01, -point.z);
      vertex.set(
        width * 0.5 + point.x * scale,
        height * 0.5 - point.y * scale,
        point.z
      );
    }
    return projectedVertices;
  }

  function render(world, viewCamera, force = false) {
    //Cap continuous software rendering at 30fps, but never skip a still frame.
    const now = performance.now();
    if (!force && now - lastRenderTime < 1000 / 30 - 1) {
      return false;
    }
    lastRenderTime = now;
    context.clearRect(0, 0, width, height);
    world.updateMatrixWorld(true);
    viewCamera.updateMatrixWorld(true);
    cameraInverse.copy(viewCamera.matrixWorldInverse);
    focalLength = height / (2 * Math.tan(THREE.MathUtils.degToRad(viewCamera.fov * 0.5)));
    //Follow the scroll preset, not the camera's eased position during navigation.
    contactBlend = THREE.MathUtils.clamp(updateCamPos.y / sectionConfigs[5].cam.y, 0, 1);
    const isContactScene = contactBlend > 0;
    visibleMeshes.length = 0;

    world.traverseVisible((object) => {
      if (!object.isMesh || !object.geometry?.attributes.position || !object.material) {
        return;
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (!materials.some((material) => material.visible !== false && material.opacity > 0)) {
        return;
      }
      if (!object.geometry.boundingSphere) {
        object.geometry.computeBoundingSphere();
      }
      worldCenter.copy(object.geometry.boundingSphere.center).applyMatrix4(object.matrixWorld);
      projectedCenter.copy(worldCenter).project(viewCamera);
      if (
        projectedCenter.z > 1.2 ||
        Math.abs(projectedCenter.x) > 2.4 ||
        Math.abs(projectedCenter.y) > 2.4
      ) {
        return;
      }
      viewCenter.copy(worldCenter).applyMatrix4(cameraInverse);
      const material = materials[0];
      //Fog-exempt objects must still disappear beyond the scene's depth.
      if (!isContactScene && (viewCenter.z < -world.fog.far || projectedCenter.z < -1)) {
        return;
      }
      const fogAlpha = world.fog && material.fog
        ? THREE.MathUtils.clamp((world.fog.far + projectedCenter.z) / (world.fog.far - world.fog.near), 0, 1)
        : 1;
      if (!fogAlpha) {
        return;
      }
      visibleMeshes.push({ object, depth: projectedCenter.z, center: worldCenter.clone(), fogAlpha });
    });
    visibleMeshes.sort((a, b) => b.depth - a.depth);

    visibleMeshes.forEach(({ object, center, fogAlpha }) => {
      const geometry = object.geometry;
      const material = Array.isArray(object.material) ? object.material[0] : object.material;
      const vertices = projectMesh(object);
      const indices = geometry.index?.array;
      const count = geometry.index?.count || geometry.attributes.position.count;
      const isCube = object.parent === cubesGroup;
      const isGlobe = object.parent === earthGroup;
      const isCloud = object.parent?.parent === earthGroup;
      const isFlag = Boolean(material.map);
      const triangleStep = isGlobe || isCloud ? 12 : 3;
      const color = material.color.clone();
      const isDark = color.r + color.g + color.b < 0.22;
      if (isDark && isCube) {
        color.lerp(lightTop.color, 0.48);
      }
      const shade = 0.68 + Math.sin(center.x + center.y + vertices[0].x * 0.018 + vertices[0].y * 0.012) * 0.18;
      color.multiplyScalar(shade);
      const opacity = (material.transparent ? material.opacity : 1) * fogAlpha;
      context.lineJoin = "round";
      context.lineWidth = material.wireframe ? 0.65 : 0.8;
      context.strokeStyle = color.getStyle();
      context.fillStyle = color.getStyle();

      if (object.parent === particlesGroup || object.parent === starGroup) {
        const vertex = vertices[0];
        if (vertex.z < -0.1) {
          const size = object.parent === particlesGroup ? 1.2 : 0.75;
          context.fillStyle = material.color.getStyle();
          context.globalAlpha = material.opacity * 0.65 * fogAlpha;
          context.fillRect(vertex.x - size / 2, vertex.y - size / 2, size, size);
        }
        return;
      }

      if (isGlobe || isCloud) {
        //Batch the globe's wireframe instead of issuing thousands of painting calls.
        context.globalAlpha = opacity * 0.8;
        context.beginPath();
        for (let index = 0; index + 2 < count; index += triangleStep) {
          const a = vertices[indices ? indices[index] : index];
          const b = vertices[indices ? indices[index + 1] : index + 1];
          const c = vertices[indices ? indices[index + 2] : index + 2];
          if (a.z > -0.1 || b.z > -0.1 || c.z > -0.1) {
            continue;
          }
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.lineTo(c.x, c.y);
          context.closePath();
        }
        context.stroke();
        return;
      }
      if (isFlag) {
        if (!flagImage.complete || !flagImage.naturalWidth) {
          return;
        }
        context.globalAlpha = opacity;
        context.beginPath();
        for (let index = 0; index + 2 < count; index += 3) {
          const a = vertices[indices ? indices[index] : index];
          const b = vertices[indices ? indices[index + 1] : index + 1];
          const c = vertices[indices ? indices[index + 2] : index + 2];
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.lineTo(c.x, c.y);
          context.closePath();
        }
        context.save();
        context.clip();
        const position = geometry.attributes.position;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let vertexIndex = 0; vertexIndex < position.count; vertexIndex++) {
          const vertex = vertices[vertexIndex];
          minX = Math.min(minX, vertex.x);
          maxX = Math.max(maxX, vertex.x);
          minY = Math.min(minY, vertex.y);
          maxY = Math.max(maxY, vertex.y);
        }
        context.drawImage(flagImage, minX, minY, maxX - minX, maxY - minY);
        context.restore();
        return;
      }
      //Solid objects share one path per material rather than painting each face.
      context.globalAlpha = opacity * (isCube ? 0.65 : 0.8);
      context.beginPath();
      let solidPath = false;
      for (let index = 0; index + 2 < count; index += 3) {
        const a = vertices[indices ? indices[index] : index];
        const b = vertices[indices ? indices[index + 1] : index + 1];
        const c = vertices[indices ? indices[index + 2] : index + 2];
        if (a.z > -0.1 || b.z > -0.1 || c.z > -0.1) {
          continue;
        }
        const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (Math.abs(area) < 0.08) {
          continue;
        }
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.lineTo(c.x, c.y);
        context.closePath();
        solidPath = true;
      }
      if (!solidPath) {
        return;
      }
      if (!material.wireframe && material.opacity > 0.1) {
        context.globalAlpha = opacity * (isDark ? 0.14 : 0.48);
        context.fill();
        context.globalAlpha = opacity * (isCube ? 0.65 : 0.8);
      }
      context.stroke();
    });
    context.globalAlpha = 1;
    return true;
  }

  return {
    domElement: targetCanvas,
    shadowMap: {},
    render,
    setPixelRatio(value) {
      this.setSize(width, height, false);
    },
    setSize(nextWidth, nextHeight) {
      width = Math.max(1, nextWidth);
      height = Math.max(1, nextHeight);
      pixelRatio = Math.min(Math.sqrt(2000000 / (width * height)), window.devicePixelRatio || 1, 1.5);
      targetCanvas.width = Math.round(width * pixelRatio);
      targetCanvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      lastRenderTime = -Infinity;
    },
    setClearAlpha() {},
    set outputEncoding(value) {},
  };
}
let canvas = document.querySelector(".webgl");
let renderer = null;
let hasRenderedScene = false;
const rendererPixelRatio = Math.min(window.devicePixelRatio, 1.5);

function configureRenderer() {
  if (!renderer) {
    return;
  }
  renderer.setPixelRatio(rendererPixelRatio);
  renderer.setSize(sizes.width, sizes.height, false);
  renderer.setClearAlpha(0);
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputEncoding = THREE.sRGBEncoding;
}
function updateFallbackState() {
  hasRenderedScene = false;
  const classes = document.documentElement.classList;
  classes.remove("has-rendered-scene");
  classes.toggle("no-webgl", Boolean(renderer));
  classes.toggle("no-scene", !renderer);
}
//A WebGL canvas cannot switch to 2D, so give the fallback a fresh surface.
function useCanvasRenderer() {
  try {
    renderer?.dispose?.();
  } catch (error) {
    //The graphics driver may already be unavailable.
  }
  const replacement = canvas.cloneNode(false);
  canvas.replaceWith(replacement);
  canvas = replacement;
  try {
    renderer = createCanvas3DRenderer(canvas);
    configureRenderer();
  } catch (error) {
    renderer = null;
  }
  updateFallbackState();
}
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  configureRenderer();
  canvas.addEventListener("webglcontextlost", (event) => {
    if (event.currentTarget === canvas) {
      useCanvasRenderer();
      resumeAnimation();
    }
  }, { once: true });
} catch (error) {
  useCanvasRenderer();
}

//SCENE1 OBJECTS
//Space size
function spaceRandom(num = 1) {
  var setNumber = -Math.random() * num + Math.random() * num;
  return setNumber;
}

//Cubes
const cubesGroup = new THREE.Object3D();
scene.add(cubesGroup);
function generateCube() {
  //Init object
  const geometry = new THREE.IcosahedronGeometry(1);
  const material = new THREE.MeshStandardMaterial({
    color: 0x111111,
    roughness: 0.4,
    metalness: 0.5,
  });
  const cube = new THREE.Mesh(geometry, material);
  cube.speedRotation = Math.random() * 0.1;
  cube.positionX = spaceRandom();
  cube.positionY = spaceRandom();
  cube.positionZ = spaceRandom();
  cube.castShadow = true;
  cube.receiveShadow = true;
  //Behavior
  const newScaleValue = spaceRandom(0.3);
  cube.scale.set(newScaleValue, newScaleValue, newScaleValue);
  cube.rotation.x = spaceRandom((180 * Math.PI) / 180);
  cube.rotation.y = spaceRandom((180 * Math.PI) / 180);
  cube.rotation.z = spaceRandom((180 * Math.PI) / 180);
  cube.position.set(cube.positionX, cube.positionY, cube.positionZ);
  cubesGroup.add(cube);
}

//Particles
const particlesGroup = new THREE.Object3D();
scene.add(particlesGroup);
function generateParticle() {
  const geometry = new THREE.CircleGeometry(0.1, 5);
  const material = new THREE.MeshPhysicalMaterial({
    color: white,
    side: THREE.DoubleSide,
  });
  const particle = new THREE.Mesh(geometry, material);
    particle.position.set(spaceRandom(2), spaceRandom(2), spaceRandom(2));
    particle.rotation.set(spaceRandom(), spaceRandom(), spaceRandom());
    const scale = 0.001 + Math.abs(spaceRandom(0.03));
    particle.scale.set(scale, scale, scale);
    particle.speedValue = spaceRandom(1);
    particlesGroup.add(particle);
}

//SCENE2 OBJECTS
//Globe
let wave = new THREE.Vector3();
let noise = makeNoise4D(Date.now());
let clock = new THREE.Clock();

const earthGroup = new THREE.Object3D();
earthGroup.position.set(0, 0, -10);
earthGroup.rotation.x = -Math.PI / 2;
scene.add(earthGroup);

function generateEarth() {
  const geometry = new THREE.CylinderGeometry(4, 3, 10, 60, 30, true);
  const material = new THREE.MeshStandardMaterial({
    color: 0x00ffb7,
    wireframe: true,
    fog: false,
  });
  geometry.positionData = [];
  for (let i = 0; i < geometry.attributes.position.count; i++){
    wave.fromBufferAttribute(geometry.attributes.position, i);
    geometry.positionData.push(wave.clone());
  }
  const earth = new THREE.Mesh(geometry, material);
  earthGroup.add(earth);
}

//Clouds
function generateCloud() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffd000,
    transparent: true,
    opacity: 0.5,
    wireframe: true,
    fog: false,
  });
  const cloudGroup = new THREE.Object3D();
  const cloudAmount = Math.floor(Math.random()*3+2);
  for (let i = 0; i < cloudAmount; i++ ) {
    const geometry = new THREE.IcosahedronGeometry(1);
    const cloud = new THREE.Mesh(geometry, material);
    const scale = 0.27/Math.floor(Math.random()*2+1);
    cloud.scale.set(scale, scale, scale);
    cloud.position.set(Math.random()+0.5, -Math.random()/2, Math.random()/3)
    cloud.rotation.set(Math.random()*Math.PI*2, Math.random()*Math.PI*2, Math.random()*Math.PI*2);
    cloudGroup.add(cloud);
  }
  cloudGroup.position.set(0, Math.random()*5+2, Math.random()+4.5);
  cloudGroup.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI*2*(Math.random()*10)));
  earthGroup.add(cloudGroup);
}

//Stars
const starGroup = new THREE.Object3D();
scene.add(starGroup);
function generateStar() {
  const ranSize = Math.random()*0.01+0.01;
  const geometry = new THREE.SphereGeometry(ranSize, 8, 8);
  const material = new THREE.MeshStandardMaterial({ color: black, fog: false });
  const star = new THREE.Mesh(geometry, material);
  star.position.set(Math.random()*18-9, Math.random()*10-9, Math.random()*20-30);
  starGroup.add(star);
}

//Airplane
let airPlaneNewPos = new THREE.Vector3(0, -5, -5);
let flagVertexCount;

const airPlaneGroup = new THREE.Object3D();
airPlaneGroup.position.set(0, -5, -5);
airPlaneGroup.scale.set(0.35, 0.35, 0.35),
scene.add(airPlaneGroup);

function generateAirPlane() {
  const matWhite = new THREE.MeshStandardMaterial({
    color: white,
    emissive: 0x5e5e5e,
    roughness: 0.5,
    metalness: 1,
    flatShading: true,
    fog: false,
  });
  const matPurple = new THREE.MeshStandardMaterial({
    color: 0x6a00ff,
    emissive: 0x1c0f45,
    roughness: 0.5,
    metalness: 1,
    flatShading: true,
    fog: false,
  });
  const matBlack = new THREE.MeshStandardMaterial({
    color: 0x111111,
    roughness: 0.5,
    metalness: 1,
    flatShading: true,
    fog: false,
  });
  const flagText = new THREE.TextureLoader().load("./images/Flag_of_India.png");
  // Use sRGB encoding for correct color rendering
  flagText.encoding = THREE.sRGBEncoding;
  // Use an unlit material so the flag texture shows true colors
  const matFlag = new THREE.MeshBasicMaterial({
    map: flagText,
    side: THREE.DoubleSide,
    fog: false,
  });

  const fan1Geo = new THREE.BoxGeometry(0.05, 1.2, 0.2);
  const fan1 = new THREE.Mesh(fan1Geo, matWhite);
  fan1.position.set(1.3, 0, 0);
  airPlaneGroup.add(fan1);

  const fan2Geo = new THREE.BoxGeometry(0.05, 0.2, 1.2);
  const fan2 = new THREE.Mesh(fan2Geo, matWhite);
  fan2.position.set(1.3, 0, 0);
  airPlaneGroup.add(fan2);

  const flagGeo = new THREE.PlaneGeometry(1.4, 0.8, 10, 1);
  const flag = new THREE.Mesh(flagGeo, matFlag);
  flag.position.set(-1.45, 0, 0);
  airPlaneGroup.add(flag);
  flagVertexCount = flagGeo.attributes.position.count;

  const headGeo = new THREE.TorusGeometry(0.35, 0.2, 8, 20);
  const head = new THREE.Mesh(headGeo, matWhite);
  head.rotation.set(0, Math.PI/2, 0);
  head.position.set(0.95, 0, 0);
  airPlaneGroup.add(head);

  const bodyGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.5, 20, 1, true);
  const body = new THREE.Mesh(bodyGeo, matPurple);
  body.rotation.set(0, 0, Math.PI/2);
  body.position.set(0.6, 0, 0);
  airPlaneGroup.add(body);

  const tailGeo = new THREE.CylinderGeometry(0.3, 0.5, 0.7, 20, 1, true);
  const tail = new THREE.Mesh(tailGeo, matPurple);
  tail.rotation.set(0, 0, Math.PI/2);
  tail.position.set(0, 0, 0);
  airPlaneGroup.add(tail);

  const endGeo = new THREE.ConeGeometry(0.3, 0.3, 20, 1, true);
  const end = new THREE.Mesh(endGeo, matPurple);
  end.rotation.set(0, 0, Math.PI/2);
  end.position.set(-0.5, 0, 0);
  airPlaneGroup.add(end);

  const fanCenGeo = new THREE.ConeGeometry(0.2, 0.3, 20, 1, true);
  const fanCen = new THREE.Mesh(fanCenGeo, matPurple);
  fanCen.rotation.set(0, 0, -Math.PI/2);
  fanCen.position.set(1.3, 0, 0);
  airPlaneGroup.add(fanCen);

  const wingGeo = new THREE.BoxGeometry( 0.7, 0.06, 3);
  const wing = new THREE.Mesh(wingGeo, matWhite);
  wing.position.set(0.4, 0.15, 0);
  wing.rotation.set(0, 0, Math.PI/20);
  airPlaneGroup.add(wing);

  const wheelGeo = new THREE.TorusGeometry(0.12, 0.13, 10, 10);
  const wheel1 = new THREE.Mesh(wheelGeo, matBlack);
  wheel1.position.set(0.4, -0.4, 0.6);
  airPlaneGroup.add(wheel1);
  const wheel2 = new THREE.Mesh(wheelGeo, matBlack);
  wheel2.position.set(0.4, -0.4, -0.6);
  airPlaneGroup.add(wheel2);

  const pilotGeo = new THREE.SphereGeometry(0.3, 10, 10);
  const pilot = new THREE.Mesh(pilotGeo, matWhite);
  pilot.position.set(0.23, 0.55, 0);
  airPlaneGroup.add(pilot);

  const helmet = new THREE.Mesh(wheelGeo, matBlack);
  helmet.scale.set(1, 1.5, 1);
  helmet.position.set(0.375, 0.65, 0);
  helmet.rotation.set(Math.PI/2, 0, 0);
  airPlaneGroup.add(helmet);
}

//RESIZE WINDOW
let measureFrame = null;
function scheduleMeasureSections() {
  if (measureFrame === null) {
    measureFrame = requestAnimationFrame(() => {
      measureFrame = null;
      measureSections();
    });
  }
}
function onWindowResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (width === sizes.width && height === sizes.height) {
    return;
  }
  sizes.width = width;
  sizes.height = height;
  const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
  if (renderer) {
    renderer.setPixelRatio(pixelRatio);
  }
  if (renderer) {
    renderer.setSize(width, height, false);
  }
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  scheduleMeasureSections();
}
window.addEventListener("resize", onWindowResize, { passive: true });

//MOUSE EVENT
const mouse = new THREE.Vector2();
function onMouseMove(event) {
  if (reducedMotion.matches) {
    return;
  }
  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = (event.clientY / window.innerHeight) * 2 + 1;
  //Update airplane
  airPlaneNewPos.x = (event.clientX * 3 / window.innerWidth) - 1.5;
  airPlaneNewPos.y = - (event.clientY * 1.6 / window.innerHeight) - 4.2;
  airPlaneGroup.rotation.z = airPlaneGroup.rotation.x = airPlaneNewPos.y - airPlaneGroup.position.y;
}
window.addEventListener("mousemove", onMouseMove, false);

//TOUCH EVENT FOR MOBILE
function onTouchMove(event) {
  if (reducedMotion.matches) {
    return;
  }
  mouse.x = (event.changedTouches[0].clientX / window.innerWidth) * 2 - 1;
  mouse.y = (event.changedTouches[0].clientY / window.innerHeight) * 2 + 1;
  //Update airplane
  airPlaneNewPos.x = (event.changedTouches[0].clientX * 3 / window.innerWidth) - 1.5;
  airPlaneNewPos.y = - (event.changedTouches[0].clientY * 1.6 / window.innerHeight) - 4.2;
  airPlaneGroup.rotation.z = airPlaneGroup.rotation.x = airPlaneNewPos.y - airPlaneGroup.position.y;
}
window.addEventListener("touchmove", onTouchMove, { passive: true });

//INTERFACE MOTION
const main = document.querySelector("main");
const sections = main.querySelectorAll("section");
let interfaceReady = false;
const revealAnimations = new Map();
const revealedElements = new WeakSet();
const parallaxItems = [];
const loadingStartedAt = performance.now();
const pageLoader = document.querySelector(".pageLoader");

function getSectionRevealItems(section) {
  return Array.from(section.children).flatMap((item) => {
    if (item.matches(".projectGrid, .achievementGrid")) {
      return Array.from(item.querySelectorAll(":scope > .project, :scope > .achievementCard"));
    }
    return [item];
  });
}

function prepareRevealItem(item) {
  if (item.parentElement.classList.contains("revealGroup")) {
    return item.parentElement;
  }
  const group = document.createElement("div");
  group.className = "revealGroup";
  if (item.matches(".project, .achievementCard")) {
    group.classList.add("revealGridItem");
  }
  item.parentNode.insertBefore(group, item);
  group.appendChild(item);
  item.classList.add("revealItem");
  const section = item.closest("section");
  const depth = item.matches(".project, .achievementCard") ? 5 : 12;
  parallaxItems.push({ item: group, section, depth });
  return group;
}

function revealSection(section) {
  if (section.dataset.revealed === "true" || reducedMotion.matches || !interfaceReady) {
    return;
  }
  section.dataset.revealed = "true";
  getSectionRevealItems(section).forEach((item, index) => {
    const group = prepareRevealItem(item);
    const delay = Math.min(index * 65, 260);
    if (item.matches(".project, .achievementCard")) {
      group.dataset.revealTarget = "true";
      group.dataset.revealDelay = String(delay);
      revealObserver.observe(group);
    } else {
      revealElement(group, delay);
    }
  });
}

function revealElement(group, delay = 0) {
  if (revealedElements.has(group) || reducedMotion.matches) {
    return;
  }
  revealedElements.add(group);
  const animation = group.animate([
    { opacity: 0, transform: "translate3d(0, 24px, 0)" },
    { opacity: 1, transform: "translate3d(0, 0, 0)" },
  ], {
    duration: 620,
    delay,
    easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    fill: "backwards",
  });
  revealAnimations.set(group, animation);
  animation.finished.then(() => {
    animation.cancel();
    revealAnimations.delete(group);
  }).catch(() => {});
}

function updateParallax() {
  if (reducedMotion.matches) {
    parallaxItems.forEach(({ item }) => item.style.setProperty("--parallax-y", "0px"));
    return;
  }
  const viewportHeight = main.clientHeight;
  const scrollTop = main.scrollTop;
  parallaxItems.forEach(({ item, section, depth }) => {
    const sectionIndex = Array.prototype.indexOf.call(sections, section);
    const localScroll = scrollTop - (sectionOffsets[sectionIndex] || 0);
    const movement = Math.max(-viewportHeight * 0.5, Math.min(viewportHeight * 0.5, localScroll));
    item.style.setProperty("--parallax-y", `${(-movement / viewportHeight * depth).toFixed(2)}px`);
  });
}

const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          if (entry.target.matches("section")) {
            revealSection(entry.target);
          } else {
            revealElement(entry.target, Number(entry.target.dataset.revealDelay));
          }
          revealObserver.unobserve(entry.target);
        }
      });
    }, { root: main, rootMargin: "0px 0px -10%", threshold: 0.08 })
  : null;
sections.forEach((section) => {
  if (revealObserver) {
    revealObserver.observe(section);
  } else {
    section.dataset.revealed = "true";
  }
});

function finishPageLoad() {
  if (interfaceReady) {
    return;
  }
  interfaceReady = true;
  clearTimeout(window.__portfolioReveal);
  document.documentElement.classList.remove("is-loading");
  document.documentElement.classList.add("is-ready");
  if (pageLoader) {
    pageLoader.setAttribute("aria-hidden", "true");
    if (reducedMotion.matches) {
      pageLoader.hidden = true;
    } else {
      setTimeout(() => { pageLoader.hidden = true; }, 600);
    }
  }
  const initialSection = sections[Math.max(0, Math.min(activeSectionIndex, sections.length - 1))];
  revealSection(initialSection);
}
let initialVisit = true;
try {
  initialVisit = performance.getEntriesByType("navigation")[0]?.type !== "back_forward";
} catch (error) {
  initialVisit = true;
}
window.addEventListener("load", () => {
  const minimumDuration = initialVisit && !reducedMotion.matches ? 650 : 0;
  setTimeout(finishPageLoad, Math.max(0, minimumDuration - (performance.now() - loadingStartedAt)));
}, { once: true });
setTimeout(finishPageLoad, 8000);

//SCROLL CHAPTERS
const sectionConfigs = [
  { stars: black, top: yellow, back: red, fill: purple, cam: [-0.3, 0, 5] },
  { stars: black, top: green, back: yellow, fill: purple, cam: [-0.55, 0, 5] },
  { stars: black, top: cyan, back: purple, fill: blue, cam: [-0.1, 0, 5] },
  { stars: black, top: red, back: purple, fill: blue, cam: [-0.1, 0, 5] },
  { stars: 0x101010, top: yellow, back: cyan, fill: purple, cam: [-0.2, 0, 5] },
  { stars: 0x545454, top: black, back: black, fill: black, cam: [0, -4.5, 10] },
].map((config) => ({
  stars: new THREE.Color(config.stars),
  top: new THREE.Color(config.top),
  back: new THREE.Color(config.back),
  fill: new THREE.Color(config.fill),
  cam: new THREE.Vector3(...config.cam),
}));
const starColor = new THREE.Color(black);
const cameraTarget = new THREE.Vector3();

let sectionOffsets = [];
let activeSectionIndex = 0;
let activeSectionFrame = null;
let lastScrollTop = 0;
let scrollIdleTimer = null;
const sectionVisibilityObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle("is-offscreen", !entry.isIntersecting);
      });
    }, { root: main, rootMargin: "20% 0px", threshold: 0 })
  : null;
if (sectionVisibilityObserver) {
  sections.forEach((section) => sectionVisibilityObserver.observe(section));
}

function measureSections() {
  const mainTop = main.getBoundingClientRect().top;
  sectionOffsets = Array.from(sections, (section) => (
    section.getBoundingClientRect().top - mainTop + main.scrollTop
  ));
  scheduleActiveSectionUpdate();
}

//HOLD THE SCENE WITHIN A CHAPTER, BLEND AT ITS NEXT BOUNDARY
function updateActiveSection() {
  activeSectionFrame = null;
  const viewportHeight = main.clientHeight;
  const scrollTop = main.scrollTop;
  const scrollDirection = Math.sign(scrollTop - lastScrollTop);
  const readingLine = scrollTop + viewportHeight * 0.35;
  const chapterDeadZone = Math.min(viewportHeight * 0.06, 48);
  let nextActiveSectionIndex = 0;
  let sceneIndex = 0;
  sectionOffsets.forEach((offset, index) => {
    if (offset <= readingLine) {
      nextActiveSectionIndex = index;
    }
    if (offset <= scrollTop) {
      sceneIndex = index;
    }
  });
  if (staticSectionNumber === 0) {
    activeSectionIndex = nextActiveSectionIndex;
  } else if (
    nextActiveSectionIndex > activeSectionIndex &&
    scrollDirection >= 0 &&
    readingLine >= sectionOffsets[nextActiveSectionIndex] + chapterDeadZone
  ) {
    activeSectionIndex = nextActiveSectionIndex;
  } else if (
    nextActiveSectionIndex < activeSectionIndex &&
    scrollDirection <= 0 &&
    readingLine <= sectionOffsets[activeSectionIndex] - chapterDeadZone
  ) {
    activeSectionIndex = nextActiveSectionIndex;
  }
  lastScrollTop = scrollTop;
  const nextIndex = Math.min(sceneIndex + 1, sectionConfigs.length - 1);
  const nextTop = sectionOffsets[nextIndex] - scrollTop;
  let progress = nextIndex === sceneIndex ? 0 : THREE.MathUtils.clamp(
    (viewportHeight * 0.8 - nextTop) / (viewportHeight * 0.65), 0, 1
  );
  progress = progress * progress * (3 - 2 * progress);
  const current = sectionConfigs[reducedMotion.matches ? activeSectionIndex : sceneIndex];
  const next = reducedMotion.matches ? current : sectionConfigs[nextIndex];
  updateCamPos.lerpVectors(current.cam, next.cam, progress);
  updateParallax();
  lightTopColor.lerpColors(current.top, next.top, progress);
  lightBackColor.lerpColors(current.back, next.back, progress);
  fillLightColor.lerpColors(current.fill, next.fill, progress);
  starColor.lerpColors(current.stars, next.stars, progress);

  const sectionNumber = activeSectionIndex + 1;
  if (sectionNumber !== staticSectionNumber) {
    highLightNavLink(sectionNumber);
    highLightHamburger(sectionNumber);
    changeFooter(sectionNumber);
    staticSectionNumber = sectionNumber;
  }
  if (reducedMotion.matches && !document.hidden) {
    animate(performance.now());
  }
}
function scheduleActiveSectionUpdate() {
  if (activeSectionFrame === null) {
    activeSectionFrame = requestAnimationFrame(updateActiveSection);
  }
}
function onMainScroll() {
  document.documentElement.classList.add("is-scrolling");
  clearTimeout(scrollIdleTimer);
  scrollIdleTimer = setTimeout(() => {
    document.documentElement.classList.remove("is-scrolling");
  }, 140);
  scheduleActiveSectionUpdate();
}
main.addEventListener("scroll", onMainScroll, { passive: true });
window.addEventListener("hashchange", scheduleActiveSectionUpdate);
window.addEventListener("load", scheduleMeasureSections);
window.addEventListener("pageshow", scheduleMeasureSections);
if ("ResizeObserver" in window) {
  const sectionObserver = new ResizeObserver(scheduleMeasureSections);
  sections.forEach((section) => sectionObserver.observe(section));
}
if (document.fonts) {
  document.fonts.ready.then(scheduleMeasureSections);
}

//TACTILE CARD AND BUTTON FEEDBACK
document.querySelectorAll(".project").forEach((card) => {
  let tiltFrame = null;
  let pointerX = 0;
  let pointerY = 0;
  function renderTilt() {
    tiltFrame = null;
    if (!finePointer.matches || reducedMotion.matches) {
      return;
    }
    const rect = card.getBoundingClientRect();
    const relativeX = (pointerX - rect.left) / rect.width;
    const relativeY = (pointerY - rect.top) / rect.height;
    card.style.setProperty("--pointer-x", `${(relativeX * 100).toFixed(1)}%`);
    card.style.setProperty("--pointer-y", `${(relativeY * 100).toFixed(1)}%`);
    card.style.setProperty("--tilt-x", `${((0.5 - relativeY) * 3).toFixed(2)}deg`);
    card.style.setProperty("--tilt-y", `${((relativeX - 0.5) * 4).toFixed(2)}deg`);
  }
  card.addEventListener("pointermove", (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (tiltFrame === null) {
      tiltFrame = requestAnimationFrame(renderTilt);
    }
  }, { passive: true });
  card.addEventListener("pointerleave", () => {
    if (tiltFrame !== null) {
      cancelAnimationFrame(tiltFrame);
      tiltFrame = null;
    }
    card.style.setProperty("--tilt-x", "0deg");
    card.style.setProperty("--tilt-y", "0deg");
  }, { passive: true });
});

//EXPAND NAVBAR HAMBURGER
const hamburger = document.querySelector(".hamburger");
const subMenu = document.querySelector(".subMenu");
const hamburgerLine = hamburger.querySelectorAll(".line");
function setMenuOpen(open) {
  hamburger.classList.toggle("is-active", open);
  hamburger.setAttribute("aria-expanded", String(open));
  subMenu.style.display = open ? "flex" : "";
  highLightHamburger(activeSectionIndex + 1);
}
hamburger.addEventListener("click", function() {
  setMenuOpen(!this.classList.contains("is-active"));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && hamburger.classList.contains("is-active")) {
    setMenuOpen(false);
    hamburger.focus();
  }
});
window.matchMedia("(max-width: 1000px)").addEventListener("change", (event) => {
  if (!event.matches) {
    setMenuOpen(false);
  }
});
setMenuOpen(false);

//COLLAPSE SUBMENU ON CHOOSE
const navLinks = document.querySelectorAll(".navEach");
navLinks.forEach((each) => {
  each.addEventListener("click", () => setMenuOpen(false));
});

//IMAGE GALLERIES
document.querySelectorAll(".projectGallery").forEach((gallery) => {
  const imageWrap = gallery.querySelector(".imageWrap");
  const pictures = gallery.querySelectorAll(".picture");
  const controls = gallery.querySelector(".imgIndex");
  const imageCount = gallery.querySelector(".imageCount");
  const prevButton = gallery.querySelector(".prevImg");
  const nextButton = gallery.querySelector(".nextImg");
  if (pictures.length < 2 || !imageWrap || !controls || !imageCount || !prevButton || !nextButton) {
    return;
  }
  let currentImage = 0;
  function updateImage() {
    imageWrap.style.transform = `translateX(-${currentImage * 100}%)`;
    imageCount.textContent = `${currentImage + 1} / ${pictures.length}`;
    pictures.forEach((picture, index) => {
      if (index === currentImage) {
        picture.removeAttribute("aria-hidden");
      } else {
        picture.setAttribute("aria-hidden", "true");
      }
    });
  }
  function changeImage(direction) {
    currentImage = (currentImage + direction + pictures.length) % pictures.length;
    updateImage();
    const whoosh = new Audio("./audios/Whoosh.mp3");
    whoosh.play();
  }
  prevButton.addEventListener("click", () => changeImage(-1));
  nextButton.addEventListener("click", () => changeImage(1));
  gallery.addEventListener("keydown", (event) => {
    if (event.target !== prevButton && event.target !== nextButton) {
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      changeImage(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  updateImage();
  gallery.classList.add("is-enhanced");
  controls.hidden = false;
});

//SOUND TOGGLE
const backgroundSound = new Audio("./audios/Gratitude_Spiritual-Moment.mp3");
let soundOn = false;
document
  .querySelector(".sound")
  .addEventListener("click", function(event) {
    this.setAttribute("aria-pressed", String(!soundOn));
    this.setAttribute("aria-label", soundOn ? "Play background music" : "Pause background music");
    if (soundOn === true) {
      this.style.opacity = 1;
      backgroundSound.pause();
      this.style.backgroundImage = "url('./icons/icon-mute-96.png')";
      soundOn = false;
    } else {
      this.style.opacity = 0.2;
      backgroundSound.play();
      backgroundSound.volume = 0.5;
      backgroundSound.loop = true;
      this.style.backgroundImage = "url('./icons/icon-sound-96.png')";
    soundOn = true;
    }
});

//WHOOSH SOUND
document.querySelectorAll("a").forEach((each) => {
  each.addEventListener("click", function(event) {
    const whoosh = new Audio("./audios/Whoosh.mp3");
    whoosh.play();
  });
});

//FUNCTIONS FOR ANIMATION
//highlight navlink according to section
let staticSectionNumber = 0;
function highLightNavLink(number) {
  const desktopNavCount = 5;
  navLinks.forEach((each) => {
    each.style.color = "beige";
    each.style.fontStyle = "normal";
    each.classList.remove("is-on");
    each.removeAttribute("aria-current");
  });
  hamburgerLine.forEach((each) => {
    each.style.backgroundColor = "beige";
  });
  if (number > 1) {
    const desktopIndex = number - 2;
    const mobileIndex = desktopIndex + desktopNavCount;
    if (navLinks[desktopIndex]) {
      navLinks[desktopIndex].style.color = "goldenrod";
      navLinks[desktopIndex].style.fontStyle = "italic";
      navLinks[desktopIndex].classList.add("is-on");
      navLinks[desktopIndex].setAttribute("aria-current", "location");
    }
    if (navLinks[mobileIndex]) {
      navLinks[mobileIndex].style.color = "goldenrod";
      navLinks[mobileIndex].style.fontStyle = "italic";
      navLinks[mobileIndex].classList.add("is-on");
      navLinks[mobileIndex].setAttribute("aria-current", "location");
    }
    const lineIndex = Math.min(desktopIndex, hamburgerLine.length - 1);
    if (lineIndex >= 0) {
      hamburgerLine[lineIndex].style.backgroundColor = "goldenrod";
    }
  }
}
//highlight hamburger line
function highLightHamburger(number) {
  hamburgerLine.forEach((each) => {
    each.style.backgroundColor = "beige";
  });
  if (hamburger.classList.contains("is-active")) {
    hamburgerLine[0].style.backgroundColor = "goldenrod";
    hamburgerLine[3].style.backgroundColor = "goldenrod";
    return;
  }
  if (number > 1) {
    const lineIndex = Math.min(number - 2, hamburgerLine.length - 1);
    if (lineIndex >= 0) {
      hamburgerLine[lineIndex].style.backgroundColor = "goldenrod";
    }
  }
}
//change footer according to section
function changeFooter(setting) {
  if (setting === 6) {
    document.querySelector("footer").style.justifyContent = "space-between";
    document.querySelector(".backToTop").style.display = "block";
    document.querySelector(".copyright").style.display = "flex";
    document.querySelector(".moveUp").style.display = "none";
  } else if (setting === 2) {
    document.querySelector("footer").style.justifyContent = "flex-end";
    document.querySelector(".backToTop").style.display = "none";
    document.querySelector(".copyright").style.display = "none";
    document.querySelector(".moveUp").style.display = "block";
  } else {
    document.querySelector("footer").style.justifyContent = "flex-end";
    document.querySelector(".backToTop").style.display = "none";
    document.querySelector(".copyright").style.display = "none";
    document.querySelector(".moveUp").style.display = "none";
  }
}
//ANIMATION
function renderScene() {
  if (!renderer) {
    return;
  }
  try {
    if (renderer.isWebGLRenderer) {
      renderer.render(scene, camera);
      //Three.js r148 reports shader link failures without throwing.
      if (renderer.info.programs.some((program) => program.diagnostics?.runnable === false)) {
        throw new Error("WebGL shader program failed to link.");
      }
    } else if (!renderer.render(scene, camera, reducedMotion.matches)) {
      return;
    }
  } catch (error) {
    if (renderer.isWebGLRenderer) {
      console.warn("WebGL background stopped drawing. Switching to Canvas 2D.", error);
      useCanvasRenderer();
      renderScene();
    } else {
      console.warn("Canvas 2D background stopped drawing.", error);
      renderer = null;
      updateFallbackState();
    }
    return;
  }
  if (!hasRenderedScene) {
    hasRenderedScene = true;
    document.documentElement.classList.add("has-rendered-scene");
  }
}
let animationFrame = null;
let previousFrameTime = performance.now();
let geometryFrame = 0;
const animate = (now = performance.now()) => {
  animationFrame = null;
  if (!renderer) {
    return;
  }
  const deltaTime = Math.min(Math.max((now - previousFrameTime) / 1000, 0), 1 / 30);
  previousFrameTime = now;
  const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-10 * deltaTime);
  geometryFrame += 1;
  const updateGeometry = (
    !document.documentElement.classList.contains("is-scrolling") ||
    geometryFrame % 3 === 0
  );
  if (!reducedMotion.matches) {
  //Scene1
  //Particles spin around
  particlesGroup.rotation.y += 0.004;
  
  //Particles rotate
  const time = performance.now() * 0.0003;
  particlesGroup.children.forEach((each) => {
    each.rotation.x += each.speedValue / 10;
    each.rotation.y += each.speedValue / 10;
    each.rotation.z += each.speedValue / 10;
  })
  
  //Cubes rotate & fly around
  cubesGroup.children.forEach((each) => {
    each.rotation.x += 0.008;
    each.rotation.y += 0.005;
    each.rotation.z += 0.003;
    each.position.x = Math.sin(time * each.positionZ) * each.positionY;
    each.position.y = Math.cos(time * each.positionX) * each.positionZ;
    each.position.z = Math.sin(time * each.positionY) * each.positionX;
  })
  
  //Cube group rotate follow mouse
  cubesGroup.rotation.y -= (mouse.x * 4 + cubesGroup.rotation.y) * 0.1;
  cubesGroup.rotation.x -= (-mouse.y * 4 + cubesGroup.rotation.x) * 0.1;
  
  //Scene2
  //Earth spin around
  earthGroup.rotation.y -= 0.005;
  
  //Earth wave
  if (updateGeometry) {
    earthGroup.children[0].geometry.positionData.forEach((p, idx) => {
      const setNoise = noise(p.x, p.y, p.z, clock.getElapsedTime());
      wave.copy(p).addScaledVector(p, setNoise);
      earthGroup.children[0].geometry.attributes.position.setY(idx, wave.y);
    });
    earthGroup.children[0].geometry.computeVertexNormals();
    earthGroup.children[0].geometry.attributes.position.needsUpdate = true;
  }
  
  //Airplane fan
  airPlaneGroup.children[0].rotation.x += 0.3;
  airPlaneGroup.children[1].rotation.x += 0.3;
  
  //Airplane flag
  if (updateGeometry) {
    for (let i = 0; i < flagVertexCount; i++) {
      const x = airPlaneGroup.children[2].geometry.attributes.position.getX(i);
      const y = airPlaneGroup.children[2].geometry.attributes.position.getY(i);
      const xangle = x + now / 200;
      const xsin = Math.sin(xangle) * 0.6;
      const yangle = y + now / 200;
      const ycos = Math.cos(yangle) * 0.1;
      airPlaneGroup.children[2].geometry.attributes.position.setZ(i, xsin + ycos);
    }
    airPlaneGroup.children[2].geometry.computeVertexNormals();
    airPlaneGroup.children[2].geometry.attributes.position.needsUpdate = true;
  }

  //Move airplane follow mouse
  airPlaneGroup.position.lerp(airPlaneNewPos, 0.1);

  }

  //Update screen
  cameraTarget.copy(updateCamPos);
  camera.position.lerp(cameraTarget, blend);
  lightTop.color.lerp(lightTopColor, blend);
  lightBack.color.lerp(lightBackColor, blend);
  fillLight.color.lerp(fillLightColor, blend);
  starGroup.children.forEach((star) => star.material.color.lerp(starColor, blend));

  renderScene();
  if (renderer && !reducedMotion.matches && !document.hidden) {
    animationFrame = requestAnimationFrame(animate);
  }
};
function resumeAnimation() {
  previousFrameTime = performance.now();
  if (!document.hidden && animationFrame === null) {
    animate(previousFrameTime);
  }
}
reducedMotion.addEventListener("change", () => {
  if (reducedMotion.matches) {
    revealAnimations.forEach((animation) => animation.cancel());
    revealAnimations.clear();
    if (revealObserver) {
      revealObserver.disconnect();
    }
    sections.forEach((section) => { section.dataset.revealed = "true"; });
    document.querySelectorAll(".project").forEach((card) => {
      card.style.setProperty("--tilt-x", "0deg");
      card.style.setProperty("--tilt-y", "0deg");
    });
    if (pageLoader) {
      pageLoader.hidden = true;
    }
  } else if (revealObserver) {
    sections.forEach((section) => {
      if (section.dataset.revealed === "true") {
        return;
      }
      revealObserver.observe(section);
      section.querySelectorAll("[data-reveal-target]").forEach((group) => {
        revealObserver.observe(group);
      });
    });
  }
  if (animationFrame !== null) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }
  updateActiveSection();
  if (!reducedMotion.matches) {
    resumeAnimation();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (animationFrame !== null) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
    }
  } else {
    resumeAnimation();
  }
});

Array(30).fill().forEach(generateCube);
Array(200).fill().forEach(generateParticle);
generateEarth();
Array(60).fill().forEach(generateCloud);
Array(80).fill().forEach(generateStar);
generateAirPlane();
measureSections();
updateActiveSection();
resumeAnimation();