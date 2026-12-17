#version 300 es
precision highp float;
in vec2 uv;
uniform float time;
uniform vec3 origin; // button centre in UV and card aspect ratio
uniform int waveCount;
uniform float radii[64]; // radius in card heights
uniform vec4 palette[4]; // left, crest, depth, interface accent
out vec4 pixel;

float hash(vec2 p) {
  vec3 v = fract(p.xyx * vec3(.1031, .11369, .13787));
  v += dot(v, v.yzx + 19.19);
  return fract((v.x + v.y) * v.z);
}

// Drift the whole grid, then vary the motion inside each cell without
// crossing its edge. A star keeps its own phase and period as it travels.
float stars(vec2 p) {
  vec2 grid = p * vec2(44., 36.) + time * vec2(-.16, .28);
  grid.x += .72 * sin(5. * p.y + time * .37);
  float seed = hash(floor(grid));
  if (seed < .86) return 0.;
  float phase = seed * 287.;
  vec2 offset = fract(seed * vec2(91., 47.)) - .5;
  vec2 cell = fract(grid) - .5 - offset * .48
            - .095 * sin(vec2(.81, .53) * time + vec2(phase, -phase));
  float twinkle = .5 + .5 * sin(phase + time * (1.3 + 2. * fract(phase)));
  float power = smoothstep(.86, .99, seed) * (.19 + .81 * twinkle * twinkle);
  float r2 = dot(cell, cell);
  float halo = exp2(-r2 * 23.);
  return power * halo * (.19 + 1.24 * halo * halo * halo);
}

// A few brighter stars in the foreground travel at a different speed.
// Their narrow diffraction spikes appear only at the peak of a twinkle.
float glints(vec2 p) {
  vec2 grid = p * vec2(13., 10.) + time * vec2(.075, .17);
  float seed = hash(floor(grid) + 37.);
  if (seed < .88) return 0.;
  vec2 delta = fract(grid) - .3 - .4 * fract(vec2(19., 73.) * seed);
  vec2 d = abs(delta);
  float blink = smoothstep(.12, 1., sin(197. * seed + time * (1. + fract(33. * seed))));
  float spike = exp2(-min(d.x, d.y) * 54. - max(d.x, d.y) * 14.);
  float halo = exp2(-dot(d, d) * 120.);
  return blink * (.18 * halo + blink * (1.5 * spike + halo * halo * halo));
}

// A curved fold, backlit on one side. Return diffuse light and edge detail.
vec2 fold(vec2 p, float t) {
  float u = p.x + .50 * p.y + .079 * sin(6. * p.y + t);
  float bend = sin(6. * u + t) + .42 * sin(11. * u - t);
  float x = u + .07 * bend;
  float d = p.y - (.546 - .475 * u + .122 * sin(5. * x - t)
                    + .050 * sin(12. * u + t) + .056 * bend);
  float curl = sin(12. * u - t + bend);
  float echo = d + .065 * curl + .068 * bend;
  float thread = 79. * x + 3. * curl + 1.6 * sin(29. * u - t);
  float rays = .53 + .23 * sin(thread) + .14 * sin(1.91 * thread + t)
                   + .10 * sin(3.46 * thread - t);
  float spread = .154 + .072 * sin(7. * x + t);
  float w = d / spread;
  float silk = exp2(-w * w) * (1. - smoothstep(-.037, .025, d));
  float edge = exp2(-abs(d) * 17.) + .52 * exp2(-abs(echo) * 27.);
  float light = .17 * exp2(-abs(d) * 6.) + .65 * edge + silk * (.32 + .55 * rays);
  float hot = exp2(-abs(d) * 83.) + .61 * exp2(-abs(echo) * 102.);
  float focus = .68 + .32 * cos(9. * u - t + curl * .43);
  return vec2(light, hot) * focus;
}

void main() {
  vec2 p = uv;
  float t = 1.56 + time * .28;
  // Refract the colour field and the stars without adding a white wash.
  if (waveCount > 0) {
    vec2 v = p - origin.xy;
    float r = length(v * vec2(origin.z, 1.));
    float offset = 0.;
    for (int i = 0; i < waveCount; ++i) {
      float wave = r - radii[i];
      float envelope = exp2(-wave * wave * 48.) * (1. - smoothstep(.64, 1.2, radii[i]));
      offset += envelope * (.086 + .045 * sin(42. * wave));
    }
    p += v / max(r, .01) * min(offset, .16);
  }

  // Two folds at different depths move through a diffuse band of light.
  vec2 q = p + vec2(.042 * sin(6. * p.y - t), .047 * cos(6. * p.x - .58 * t));
  vec2 upper = fold(q, 1.02 + .74 * t);
  float back = p.y - (.05 + .36 * q.x + .143 * sin(5.1 * q.x + .66 * t));
  float horizon = exp2(-abs(back) * 12.) + .36 * exp2(-abs(back) * 42.);
  vec2 lower = fold(vec2(1. - q.x, (1. - q.y) * .79 - .12), .72 - .73 * t);
  lower *= smoothstep(.31, .61, p.y);

  // Follow the folds with a separate tint for each layer.
  vec3 left = palette[0].rgb;
  vec3 center = palette[1].rgb;
  vec3 right = palette[2].rgb;
  float x = q.x + .12 * sin(t + q.y * 5.) - .18 * (q.y - .4) + .053 * (lower.x - upper.x);
  vec3 mainTint = mix(left, center, smoothstep(.07, .57, x));
  vec3 backTint = mix(left, right, smoothstep(.23, .75, x));
  vec3 lowTint = mix(right, left, smoothstep(.20, 1., 1. - x));

  // Two broad, drifting pools carry the colour into the shadows.
  vec2 a = (p - vec2(.18 + .11 * cos(t), .22 + .12 * sin(t))) * vec2(2.4, 3.4);
  vec2 b = (p - vec2(.83 + .13 * sin(t), .54 + .13 * cos(t))) * vec2(3., 2.2);
  vec3 sky = .006 + .29 * left * exp2(-dot(a, a)) + .36 * right * exp2(-dot(b, b));
  sky += backTint * horizon * .56;
  sky += lowTint * lower.x * 1.17;
  float light = upper.x * (1. - .48 * smoothstep(.60, 1., x));
  if (time < 1.1) {
    float sweep = q.x - (1.6 * time - .51);
    light *= 1. + .26 * exp2(-sweep * sweep * 62.);
  }
  // The bright foreground partially obscures the colours behind it.
  sky *= 1. - .86 * smoothstep(.06, .57, light);
  sky += mainTint * light * 1.18;
  float glint = .5 + .5 * sin(12. * q.x + 7. * q.y + t * 1.6);
  float hot = (.45 + .73 * glint) * upper.y + .60 * lower.y;

  // Compress peaks by scaling all channels together to preserve the hue.
  float high = max(sky.r, max(sky.g, sky.b));
  float gain = .60 + .58 * smoothstep(.07, 1., high);
  float peak = high * gain;
  float excess = max(0., peak - .63);
  float mapped = min(peak, .63) + excess / (1. + 3. * excess);
  vec3 skyColor = sky * (mapped / high);
  skyColor = mix(skyColor, mix(vec3(1.), mainTint, .25), min(.76, hot));
  skyColor += min(1., .62 * stars(p) + .84 * glints(p)) * (1. - skyColor);

  // Figma Diamond Glow: the tilted diamond stays anchored to the card
  // while the wavefront and the stars above it move.
  vec2 d = uv - .5;
  float diamond = abs(dot(d, vec2(-.088, .896))) + abs(dot(d, vec2(-1.112, -.07)));
  float glow = smoothstep(.54, 1.04, diamond);
  skyColor = mix(skyColor, palette[3].rgb, .46 * glow);
  pixel = vec4(skyColor + (hash(gl_FragCoord.xy) - .5) / 77., 1.);
}
