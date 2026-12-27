import * as T from "three";

// These effects share a clock, storm lighting and a deterministic particle field.
// All motion is computed from the original vertices in the vertex shader.
export function atmosphere(scene, origin, time, day, noise, response) {
  let seed = 229;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const uniforms = { t: time, day, focus: response };
  const common = "uniform float t,day,focus;";
  const plane = `
    varying vec2 p;
    void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
  // Polar noise wraps around the eclipse without a seam at 2π.
  const corona = new T.Mesh(
    new T.PlaneGeometry(14, 14),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: plane,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      fragmentShader:
        common +
        noise +
        `
    varying vec2 p;
    void main(){
      float r=length(p);
      if(r>6.95)discard;
      vec2 d=p/max(.001,r);
      float surge=exp(-abs(t-focus-.22)*2.9);
      float twist=t*.047+r*.18;
      vec2 uv=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*d;
      float f=fb(uv*13.+vec2(r*4.,t*.29));
      float flare=fb(d*47.+f*4.+t*.045);
      float rim=r-4.01-.055*(f-.5);
      float flame=max(rim,0.)/(.21+f*f*.63+surge*.35);
      float plasma=exp(-flame*2.2)*(.5+flare+f*.5);
      float ring=1.-smoothstep(.018,.076,abs(rim-.038));
      float rays=pow(n(d*170.+t*.07),4.)*exp(-max(rim,0.)*1.9);
      float glow=exp(-abs(rim)*1.45);
      vec3 hot=vec3(1.,.053,.009)*plasma+vec3(1.,.36,.15)*ring+
        vec3(.66,.014,.001)*(rays+.6*glow);
      vec3 core=vec3(.023,.018,.021)+vec3(.35,.008,.002)*exp(-abs(rim)*4.)*(f+.25);
      float edge=smoothstep(-.018,.013,rim);
      vec3 color=mix(core,hot,edge);
      float alpha=mix(1.,clamp(glow*.76+plasma+rays,0.,1.),edge);
      gl_FragColor=vec4(color*day,alpha*(1.-smoothstep(6.,6.95,r)));
    }`,
    }),
  );
  corona.position.set(0, 5.1, -4);
  origin.add(corona);

  // Flecks of cooling ash lift off the ring, then disappear into the fog.
  const seeds = new Float32Array(1500 * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(seeds, 3));
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 5, 0), 18);
  const embers = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        common +
        `
    varying float heat;
    void main(){
      float age=fract(position.y+t*(.048+.075*position.x));
      float angle=position.x*6.28318+.38*age;
      float surge=exp(-abs(t-focus-age)*2.);
      float radius=4.05+age*age*6.+surge*.72;
      vec3 q=vec3(cos(angle)*radius,5.1+sin(angle)*radius+age*age*3.,-3.65+age*position.z*7.);
      vec4 mv=modelViewMatrix*vec4(q,1.);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((19.+33.*position.z)/max(1.,-mv.z),1.,5.);
      heat=day*(1.-age)*(.49+.45*sin(t*3.+position.z*41.)+surge);
    }`,
      fragmentShader: `varying float heat;
    void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,.18,.04,heat*(1.-smoothstep(.08,.5,d)));}`,
    }),
  );
  embers.renderOrder = 2;
  origin.add(embers);

  // Distant birds bank in loose flocks. Four triangles per bird, a single draw.
  const wing = new T.InstancedBufferGeometry();
  wing.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        0, 0, 0.32, 0, 0, -0.42, -0.47, 0.12, 0.1, -1, 0.28, -0.16, 0.47, 0.12,
        0.1, 1, 0.28, -0.16,
      ],
      3,
    ),
  );
  wing.setIndex([0, 1, 2, 2, 1, 3, 0, 4, 1, 4, 5, 1]);
  wing.setAttribute(
    "seed",
    new T.InstancedBufferAttribute(seeds.slice(0, 3 * 108), 3),
  );
  wing.instanceCount = 108;
  const flock = new T.Mesh(
    wing,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      vertexShader:
        common +
        `attribute vec3 seed; varying float haze;
    void main(){
      float group=floor(seed.x*3.);
      float angle=.09*t+group*2.1+seed.y*.86;
      float radius=20.+seed.z*12.;
      float surge=exp(-abs(t-focus-.5)*.69);
      vec3 q=position;
      q.y+=sin(t*(6.+seed.z*3.)+seed.x*78.)*abs(q.x)*.63;
      q*=.12+seed.z*.22;
      q.y+=5.5+seed.y*4.+sin(angle*4.)*1.2+fract(seed.x*3.)*3.3+surge*seed.z*4.;
      q.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(q.xz+vec2(radius,0.));
      vec4 mv=modelViewMatrix*vec4(q,1.);
      haze=smoothstep(8.,65.,-mv.z);
      gl_Position=projectionMatrix*mv;
    }`,
      fragmentShader:
        common +
        `varying float haze;void main(){gl_FragColor=vec4(vec3(day*(.013+.32*haze)),1.);}`,
    }),
  );
  flock.frustumCulled = false;
  scene.add(flock);

  // The submerged faceted spires cast silhouettes through several depths of mist.
  const spire = new T.CylinderGeometry(0.38, 1, 1, 7, 4);
  const sides = spire.attributes.position;
  for (let i = 0; i < sides.count; i++) {
    const x = sides.getX(i),
      y = sides.getY(i),
      z = sides.getZ(i);
    const jag = 0.14 * Math.sin(11 * x + 5 * y + 4 * z);
    sides.setXYZ(
      i,
      x * (1 + jag),
      y + 0.28 * y * (x - z) + jag * 0.24,
      z * (1 + jag),
    );
  }
  const field = new T.InstancedMesh(
    spire,
    new T.MeshStandardMaterial({ color: 0x1b1c1d, flatShading: true }),
    310,
  );
  const transform = new T.Object3D();
  for (let i = 0; i < field.count; i++) {
    const a = i * 2.39996,
      r = 46 + random() * 14;
    const size = (0.5 + 0.5 * Math.sin(a * 14)) ** 4;
    transform.position.set(Math.cos(a) * r, -0.55, Math.sin(a) * r);
    transform.rotation.set(0.18 * Math.cos(a), a, 0.29 * Math.sin(a * 5));
    transform.scale.set(
      0.3 + random() * 1.6,
      2 + random() * 3 + size * random() * 23,
      1 + random() * 1.3,
    );
    transform.updateMatrix();
    field.setMatrixAt(i, transform.matrix);
  }
  scene.add(field);
}
