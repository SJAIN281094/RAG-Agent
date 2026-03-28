---
name: image-gen
description: "Generate images using Stable Diffusion: UI mockups, architecture diagrams, illustrations. Use when asked to create, generate, or draw an image, diagram, mockup, or visual."
---

# Image Generator

Generate images locally using Stable Diffusion via the RAG sidecar's `/generate-image` endpoint.

## Workflow

1. Analyze the user's request to craft an effective prompt
2. Enhance the prompt with style modifiers based on image type
3. Call the sidecar API via shell:

```bash
curl -s -X POST http://localhost:8100/generate-image \
  -H "Content-Type: application/json" \
  -d '{"prompt": "ENHANCED_PROMPT", "width": 512, "height": 512, "steps": 30}'
```

4. Report the generated image path to the user

## Prompt Enhancement

### Architecture Diagrams
Prepend: "Technical architecture diagram, clean minimal vector style, white background, labeled boxes connected by arrows, professional, "

### UI Mockups
Prepend: "UI mockup, modern clean web application design, subtle colors, professional layout, "

### General Illustrations
Prepend: "Digital illustration, clean professional style, "

## Parameters

| Parameter | Default | Description |
|-----------|---------|-------------|
| `width` | 512 | Image width in pixels |
| `height` | 512 | Image height in pixels |
| `steps` | 30 | Inference steps (more = better quality, slower) |

## Notes

- The sidecar must be running at `http://localhost:8100`
- First generation takes longer (model loading)
- CPU generation is slow (~2-5 min); GPU recommended
