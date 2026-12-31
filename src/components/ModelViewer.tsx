"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A .glb in a message, spun with the mouse. three.js is loaded only when this
 * component mounts, so the chat bundle stays light for everyone else.
 */
export default function ModelViewer({ url }: { url: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stop = false;
    let cleanup = () => undefined as void;

    (async () => {
      const THREE = await import("three");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      if (stop || !host.current) return;

      const element = host.current;
      const width = element.clientWidth || 420;
      const height = 320;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(width, height);
      element.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 2000);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a33, 2.2));
      const key = new THREE.DirectionalLight(0xffffff, 2);
      key.position.set(3, 6, 4);
      scene.add(key);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;

      let frame = 0;
      const loop = () => {
        frame = requestAnimationFrame(loop);
        controls.update();
        renderer.render(scene, camera);
      };

      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          if (stop) return;
          const model = gltf.scene;
          scene.add(model);
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          model.position.sub(center);
          const span = Math.max(size.x, size.y, size.z) || 1;
          const distance = span * 2.1;
          camera.position.set(distance * 0.55, distance * 0.4, distance * 0.75);
          camera.lookAt(0, 0, 0);
          controls.target.set(0, 0, 0);
          controls.update();
          loop();
        },
        undefined,
        () => {
          if (!stop) setFailed(true);
        }
      );

      cleanup = () => {
        cancelAnimationFrame(frame);
        controls.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })().catch(() => setFailed(true));

    return () => {
      stop = true;
      cleanup();
    };
  }, [url]);

  if (failed) {
    return (
      <div className="att-model att-model-failed">
        <span>الموديل مش قادر يتعرض هنا. نزّله وافتحه في جودوت.</span>
        <a className="btn btn-quiet" href={url} target="_blank" rel="noreferrer" download>
          تنزيل
        </a>
      </div>
    );
  }

  return <div className="att-model" ref={host} />;
}
