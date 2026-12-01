---
layout: note
title: "3DGUT: Enabling Distorted Cameras and Secondary Rays in Gaussian Splatting"
date: "2025-07-07 00:00:00 +0900"
categories: [Paper-Review]
note_kind: analysis
use_math: true
comments: true
paper_url: "https://openaccess.thecvf.com/content/CVPR2025/html/Wu_3DGUT_Enabling_Distorted_Cameras_and_Secondary_Rays_in_Gaussian_Splatting_CVPR_2025_paper.html"
venue: "CVPR 2025"
description: "3DGS의 투영 단계를 Unscented Transform으로 바꿔 왜곡 카메라와 rolling shutter를 다루고, 같은 장면을 ray tracing과 함께 그릴 수 있게 한 3DGUT를 정리한다."
tags: ["3D Vision", "Gaussian Splatting"]
---

> **한눈에 보기**
>
> - **문제** 3D Gaussian Splatting(3DGS)은 입자를 화면에 투영할 때 투영 함수를 선형으로 근사한다. 그래서 이상적인 pinhole 카메라에 묶이고, rolling shutter나 반사·굴절 같은 secondary ray 효과를 다루지 못한다.
> - **아이디어** 투영 함수 대신 입자를 근사한다. 입자마다 시그마 점 7개를 잡아 비선형 투영 함수에 그대로 통과시키고(Unscented Transform), 응답 평가와 정렬은 ray tracing 방식인 3DGRT에 맞춘다.
> - **결과** MipNeRF360에서 3DGS와 같은 PSNR 27.26을 265 FPS로 낸다(3DGS 347 FPS, 3DGRT 52 FPS). fisheye 데이터인 Scannet++에서는 전용 방법 FisheyeGS보다 PSNR이 0.96 높고(29.11 대 28.15), 입자 수는 절반 이하다(0.38M 대 1.07M).

이 글은 2025년 7월 연구실 세미나에서 발표한 자료를 바탕으로, 논문을 다시 대조해 정리한 것이다. 기준으로 삼은 판은 arXiv v2(2025년 3월 24일)이고, 본문 8쪽 뒤에 부록 A–F가 붙어 있다.

## 빠른 이유가 곧 제약이 된다

3DGS는 장면을 흐릿한 3D Gaussian 입자(particle)의 모음으로 나타낸다. 입자 하나는 위치 $$\boldsymbol{\mu}$$, 공분산 $$\boldsymbol{\Sigma}$$, 불투명도 계수 $$\sigma$$, 그리고 보는 방향에 따라 달라지는 색(3차 spherical harmonics)을 가진다. 공간의 한 점 $$\mathbf{x}$$에서 입자가 내는 응답(response)은 다음과 같다(3장, 식 (1)·(2)).

$$
\rho(\mathbf{x}) = \exp\left(-\tfrac{1}{2}(\mathbf{x}-\boldsymbol{\mu})^{\top}\boldsymbol{\Sigma}^{-1}(\mathbf{x}-\boldsymbol{\mu})\right), \qquad \boldsymbol{\Sigma} = \mathbf{R}\mathbf{S}\mathbf{S}^{\top}\mathbf{R}^{\top}
$$

$$\mathbf{R}$$은 회전 행렬, $$\mathbf{S}$$는 스케일 행렬이다. 공분산을 이렇게 나눠 두는 것은 최적화 도중에도 $$\boldsymbol{\Sigma}$$가 양의 준정부호로 남게 하기 위해서다. 이 분해는 뒤에서 두 번 다시 쓰인다.

3DGS의 프레임률이 높은 것은 입자를 rasterization으로 그리기 때문이다(1장). 3DGS가 빠른 학습과 실시간 렌더링을 준다는 점은 [Feature 3DGS 글](/paper-review/250216/)에서도 전제로 삼았던 것이다. 이 논문은 그 속도의 근원인 rasterization이 무엇을 못 하게 만드는지를 묻는다.

Rasterization에서는 입자를 먼저 카메라 영상 평면에 투영해야 어느 픽셀에 기여하는지 알 수 있다. 3DGS는 EWA(Elliptical Weighted Average) splatting을 따라, 투영된 2D 공분산을 1차 근사로 구한다(3장, 식 (3)).

$$
\boldsymbol{\Sigma}' = \mathbf{J}_{[:2,:3]}\,\mathbf{W}\,\boldsymbol{\Sigma}\,\mathbf{W}^{\top}\mathbf{J}_{[:2,:3]}^{\top}
$$

$$\mathbf{W}$$는 입자를 월드 좌표에서 카메라 좌표로 옮기는 변환이고, $$\mathbf{J}$$는 투영 변환의 Jacobian이다. 투영은 비선형 함수인데, 그 Taylor 전개에서 선형 항만 남긴 것이 $$\mathbf{J}$$다. 이렇게 얻은 2D 타원(conic) 위에서 각 픽셀의 응답을 계산한다(식 (4)).

논문은 이 선형화가 만드는 문제를 세 가지로 정리한다(4.1절).

- **고차 항을 버린다.** 완벽한 pinhole 카메라에서도 투영 오차가 생기고, 카메라 왜곡(distortion)이 클수록 오차가 커진다.
- **카메라 모델마다 Jacobian을 새로 유도해야 한다.** 예를 들어 FisheyeGS는 equidistant fisheye 모델의 Jacobian을 따로 유도했다. 번거롭고 실수하기 쉽다.
- **투영을 하나의 함수로 나타내야 한다.** rolling shutter처럼 촬영 도중 카메라 자세가 바뀌는 시간 의존 효과는 이 틀에 넣기 어렵다.

제약은 하나 더 있다. rasterization으로는 반사, 굴절, 그림자에 필요한 secondary ray를 따라갈 수 없다(1장).

입자를 ray tracing으로 그리는 방법은 두 제약을 모두 푼다. 저자가 여럿 겹치는 앞선 연구 3DGRT(3D Gaussian Ray Tracing)가 대표적이다. 그 대신 느리다. 논문은 가장 잘 최적화된 ray tracing 방법도 rasterization보다 3–4배 느리다고 적는다(2장).

그래서 논문은 rasterization 안에 머물면서 두 가지를 묻는다(1장).

1. 3DGS가 왜곡 카메라와 rolling shutter를 다루지 못하는 원인은 무엇인가.
2. rasterization의 렌더링 방식을 ray tracing의 방식과 맞출 수 있는가.

## 핵심 아이디어: 투영 함수가 아니라 입자를 근사한다

첫 질문의 답은 근사의 대상을 바꾸는 것이다. EWA splatting은 투영 함수를 선형으로 근사한다. 3DGUT(3D Gaussian Unscented Transform)는 투영 함수는 그대로 두고 입자를 점 몇 개로 근사한다. 이 점들을 시그마 점(sigma point)이라 부른다.

Unscented Transform(UT)은 원래 Unscented Kalman Filter에서 쓰던 기법이다. 비선형 변환을 거친 확률변수의 통계를 구할 때, 변환을 선형화하는 대신 분포를 대표하는 점 몇 개를 골라 정확히 변환한 뒤 그 점들로 통계를 다시 추정한다(2장). 그림 1은 세 가지 방법을 나란히 보여 준다.

![Monte Carlo 샘플링, EWA 선형화, Unscented Transform으로 Gaussian 입자를 영상 평면에 투영하는 세 방법](/assets/images/notes/e16f0a8c/fig1.png)
*그림 1. 3D Gaussian을 영상 평면에 투영하는 세 방법. Monte Carlo 샘플링(왼쪽)이 가장 정확하지만 비싸다. EWA(가운데)는 투영 함수를 선형화하고, UT(오른쪽)는 시그마 점을 정확히 투영한 뒤 2D 타원을 추정한다. (논문 Figure 2)*

두 방식의 계산 순서를 나란히 놓으면 그림 2와 같다. EWA에서 카메라 모델에 묶이는 것은 Jacobian $$\mathbf{J}$$ 하나다. UT에는 그 단계가 없다.

![EWA splatting의 선형화와 Unscented Transform의 시그마 점 투영을 단계별로 비교한 그림](/assets/images/notes/e16f0a8c/diagram1.svg)
*그림 2. 입자 하나를 투영하는 두 가지 순서. EWA는 투영 함수 g를 근사하고, UT는 입자를 점 7개로 근사한 뒤 g를 그대로 쓴다. (직접 그림, 논문 3장과 4.1절)*

두 번째 질문의 답은 3DGRT를 따라가는 것이다. 논문은 rasterization과 ray tracing의 렌더링 방식이 세 군데에서 갈린다고 본다. 어느 입자가 어느 픽셀에 기여하는지 정하는 법, 입자를 합치는 순서, 입자의 응답을 평가하는 법이다(1장, 6.2절). 3DGUT는 첫째는 rasterization에 남기고, 나머지 둘을 3DGRT에 맞춘다. 아래에서 차례로 본다.

## 시그마 점 일곱 개로 입자를 투영한다

$$N$$차원 분포의 첫 세 모멘트 이상을 맞추려면 일반적으로 시그마 점 $$2N+1$$개가 필요하다. 3D Gaussian이면 7개다. 평균에 하나, 그리고 공분산의 세 축을 따라 양쪽으로 하나씩 놓는다(4.1절, 식 (6)).

$$
\mathbf{x}_i =
\begin{cases}
\boldsymbol{\mu} & i = 0 \\
\boldsymbol{\mu} + \sqrt{(3+\lambda)\boldsymbol{\Sigma}}_{[i]} & i = 1, 2, 3 \\
\boldsymbol{\mu} - \sqrt{(3+\lambda)\boldsymbol{\Sigma}}_{[i-3]} & i = 4, 5, 6
\end{cases}
$$

$$\sqrt{\cdot}_{[i]}$$는 행렬 제곱근의 $$i$$번째 열이다. 여기서 앞의 분해가 처음 쓰인다. $$\boldsymbol{\Sigma} = \mathbf{R}\mathbf{S}\mathbf{S}^{\top}\mathbf{R}^{\top}$$이므로 제곱근을 따로 계산하지 않고 $$\mathbf{R}\mathbf{S}$$에서 읽어 낸다.

각 점에는 평균용 가중치 $$w_i^{\mu}$$와 공분산용 가중치 $$w_i^{\Sigma}$$가 붙는다(식 (7)·(8)).

$$
w_i^{\mu} =
\begin{cases}
\dfrac{\lambda}{3+\lambda} & i = 0 \\
\dfrac{1}{2(3+\lambda)} & i = 1, \dots, 6
\end{cases}
$$

$$
w_i^{\Sigma} =
\begin{cases}
\dfrac{\lambda}{3+\lambda} + (1 - \alpha^2 + \beta) & i = 0 \\
\dfrac{1}{2(3+\lambda)} & i = 1, \dots, 6
\end{cases}
$$

$$\lambda = \alpha^2(3+\kappa) - 3$$이다. $$\alpha$$는 점들이 평균 주위로 퍼지는 정도를 정하고, $$\kappa$$는 보통 0으로 두는 스케일 값이며, $$\beta$$는 분포에 대한 사전 지식을 넣는 값이다. 이 $$\alpha$$는 뒤에 나오는 불투명도 $$\alpha_i$$와 다른 기호이니 섞지 않도록 한다.

논문은 모든 실험에서 $$\alpha = 1.0$$, $$\beta = 2.0$$, $$\kappa = 0.0$$을 쓴다(4.4절). 논문이 풀어 쓰지는 않았지만, 이 값을 위 식에 넣으면 모양이 단순해진다. $$\lambda = 0$$이 되어 바깥 점 6개는 각 주축 방향으로 표준편차의 $$\sqrt{3}$$배 떨어진 곳에 놓인다. 가중치는 바깥 점이 모두 $$1/6$$이고, 가운데 점은 평균에서 0, 공분산에서 2다.

이제 점 7개를 투영 함수 $$g$$에 하나씩 통과시킨다. $$\mathbf{v}_{x_i} = g(\mathbf{x}_i)$$다. 근사는 없다. $$g$$가 어떤 비선형 함수여도 된다. 투영된 점들의 가중 평균과 가중 공분산이 2D 타원이 된다(식 (9)·(10)).

$$
\mathbf{v}_{\mu} = \sum_{i=0}^{6} w_i^{\mu}\,\mathbf{v}_{x_i}, \qquad
\boldsymbol{\Sigma}' = \sum_{i=0}^{6} w_i^{\Sigma}\,(\mathbf{v}_{x_i} - \mathbf{v}_{\mu})(\mathbf{v}_{x_i} - \mathbf{v}_{\mu})^{\top}
$$

여기서 얻는 것은 세 가지다.

- **미분이 필요 없다.** 카메라 모델을 바꿔도 Jacobian을 유도할 일이 없다. $$g$$만 바꾸면 된다.
- **rolling shutter가 그대로 들어간다.** 시그마 점마다 서로 다른 외부 파라미터(extrinsic) 행렬로 변환하면 된다(1장). 투영을 하나의 함수로 쓸 필요가 없어졌기 때문이다.
- **기존 파이프라인을 거의 건드리지 않는다.** 부록 E는 3DGS의 rasterization 절차를 의사코드로 적고, 2D Gaussian을 추정하는 함수 하나만 바꾸면 된다고 보인다. 2D 타원을 얻은 뒤의 타일 나누기와 컬링은 3DGS와 StopThePop의 방법을 그대로 쓴다.

한 가지 짚어 둘 점이 있다. 3DGUT에서 2D 타원은 응답을 계산하는 데 쓰이지 않는다. 논문의 표현으로 UT는 각 픽셀에 기여하는 입자를 빠르게 찾아 주는 가속 구조 역할만 한다(4.1절). 응답은 다음 절처럼 3D에서 따로 구한다.

## 응답은 3D에서, ray 위의 한 점에서 평가한다

3DGS는 투영된 2D 타원 위에서 응답을 계산한다. 3DGUT는 3DGRT를 따라 3D에서 직접 계산한다. ray 위에서 입자의 응답이 가장 큰 점 하나를 찾아 그 값을 쓴다(4.2절). 그림 3이 두 방식의 차이다.

![3DGS의 2D 평가와 3DGUT의 3D 평가 비교](/assets/images/notes/e16f0a8c/fig2.png)
*그림 3. 왼쪽은 영상 평면에 투영한 뒤 2D에서 응답을 구하는 3DGS, 오른쪽은 ray 위의 최대 응답점에서 3D로 구하는 3DGUT다. (논문 Figure 3)*

원점 $$\mathbf{o}$$, 방향 $$\mathbf{d}$$인 ray $$\mathbf{r}(\tau) = \mathbf{o} + \tau\mathbf{d}$$ 위에서 응답이 최대가 되는 거리는 닫힌 식으로 나온다(식 (11)).

$$
\tau_{\max} = \frac{(\boldsymbol{\mu}-\mathbf{o})^{\top}\boldsymbol{\Sigma}^{-1}\mathbf{d}}{\mathbf{d}^{\top}\boldsymbol{\Sigma}^{-1}\mathbf{d}} = \frac{-\mathbf{o}_g^{\top}\mathbf{d}_g}{\mathbf{d}_g^{\top}\mathbf{d}_g}
$$

$$\mathbf{o}_g = \mathbf{S}^{-1}\mathbf{R}^{\top}(\mathbf{o}-\boldsymbol{\mu})$$와 $$\mathbf{d}_g = \mathbf{S}^{-1}\mathbf{R}^{\top}\mathbf{d}$$는 ray의 원점과 방향을 입자 기준 좌표로 옮긴 것이다. 입자의 이동, 회전, 스케일을 되돌려 입자가 원점에 놓인 단위 Gaussian이 되는 공간이고, 부록 B는 이것을 canonical Gaussian space라 부른다. 공분산의 분해가 두 번째로 쓰이는 곳이다.

픽셀의 색은 3DGS와 같은 식으로 앞에서부터 합친다(식 (5)). 다만 불투명도 $$\alpha_i$$에 들어가는 응답이 2D 타원이 아니라 이 최대 응답점에서 나온다.

$$
\mathbf{c}(\mathbf{o}, \mathbf{d}) = \sum_{i=1}^{N} \mathbf{c}_i(\mathbf{d})\,\alpha_i \prod_{j=1}^{i-1} (1 - \alpha_j), \qquad \alpha_i = \sigma_i\,\rho_i(\mathbf{o} + \tau_{\max}\mathbf{d})
$$

$$N$$은 그 ray에 기여하는 입자 수, $$\mathbf{c}_i$$는 입자의 색이다. 응답을 $$\tau_{\max}$$에서 읽는다는 표기는 부록 B를 따랐다.

3D에서 평가하면 학습에도 이점이 있다. 3DGS는 응답을 2D에서 구하므로, 기울기가 근사된 투영 함수를 거슬러 올라가야 한다. 3DGUT의 기울기는 투영 함수를 지나지 않는다. 논문은 이것으로 근사를 피하고 수치 불안정을 줄인다고 설명한다(4.2절). 역전파 식의 유도는 부록 B에 있다.

대가도 있다. 2D 화면 공간의 기울기가 없으므로 3DGS의 densification 기준을 그대로 쓸 수 없다. 논문은 3DGRT처럼 3D 위치 기울기를 카메라까지 거리의 절반으로 나눈 값으로 대신하고, densification과 pruning을 300 iteration마다 한다(4.4절).

## 입자를 ray마다 정렬해 3DGRT와 맞춘다

합성 식과 응답 평가가 3DGRT와 같아졌으니 남은 차이는 입자의 순서다. 3DGRT는 전용 가속 구조 덕분에 ray마다 입자를 정확한 $$\tau_{\max}$$ 순서로 모은다. 3DGS는 타일 단위로 한 번에 정렬한다(4.3절).

3DGUT는 StopThePop을 따라 MLAB(multi-layer alpha blending) 근사를 쓴다. ray마다 크기 $$k$$인 버퍼를 두고(보통 $$k = 16$$) 가장 먼 hit $$k$$개를 담는다. 버퍼에 들어가지 못한 가까운 hit부터 차례로 alpha blending하고, 투과율이 0에 가까워지면 멈춘다(4.3절).

논문은 대안인 hybrid transparency도 언급한다. 가장 가까운 $$k$$개를 버퍼에 두고 그보다 먼 hit를 차례로 합치는 방식이다. 가까운 $$k$$개의 순서는 정확해지지만 모든 입자를 다 훑어야 해서, 따로 최적화하지 않으면 지나치게 느릴 수 있다고 본다(4.3절).

세 방식을 세 항목으로 정리하면 그림 4가 된다.

![3DGS, 3DGRT, 3DGUT가 입자 선택, 순서, 응답 평가를 각각 어떻게 하는지 비교한 표](/assets/images/notes/e16f0a8c/diagram2.svg)
*그림 4. 논문이 꼽은 세 가지 차이에서 3DGS, 3DGRT, 3DGUT가 각각 택한 방법. (직접 그림, 논문 1장·4.3절·6.2절)*

실험에는 두 변형이 나온다. **Ours**는 3DGS에 UT 투영(4.1절)과 3D 평가(4.2절)만 더한 것이다. **Ours (sorted)**는 여기에 ray별 정렬(4.3절)까지 더해 3DGRT와 방식을 맞춘 것이다(5장).

## 실험: pinhole에서는 같은 품질, 왜곡 카메라에서는 더 좋은 품질

구현은 3DGS와 3DGRT의 작업을 바탕으로 PyTorch와 CUDA 커널로 했고, 따로 밝히지 않은 설정은 3DGS의 값을 그대로 쓴다. 학습은 30k iteration이고 손실은 $$\mathcal{L} = \mathcal{L}_2 + 0.2\,\mathcal{L}_{\text{SSIM}}$$이다(4.4절). 속도는 NVIDIA RTX 6000 Ada 한 장에서 데이터셋의 기본 해상도로 잰 FPS다. 비교 대상은 splatting 쪽의 3DGS와 StopThePop, tracing 쪽의 3DGRT와 EVER, fisheye 전용인 FisheyeGS, 그리고 NeRF 계열의 ZipNeRF다(5장).

### 표준 벤치마크: 3DGS와 같은 품질

MipNeRF360은 야외와 실내를 합쳐 9개 장면이다. 야외 장면은 1/4, 실내 장면은 1/2로 줄였고, 다른 splatting 방법과 비교할 수 있도록 왜곡을 편 영상을 쓴다(5.1절). 입력이 pinhole이므로 3DGUT가 유리할 것이 없는 조건이다.

| 방법 | 왜곡 카메라 | PSNR↑ | SSIM↑ | LPIPS↓ | FPS↑ |
| --- | --- | --- | --- | --- | --- |
| ZipNeRF | ○ | **28.54** | **0.828** | 0.219 | 0.2 |
| 3DGS | × | 27.26 | 0.803 | 0.240 | **347** |
| Ours | ○ | 27.26 | 0.810 | 0.218 | 265 |
| StopThePop | × | 27.14 | 0.804 | 0.235 | 340 |
| 3DGRT | ○ | 27.20 | 0.818 | 0.248 | 52 |
| EVER | ○ | 27.51 | 0.825 | 0.233 | 36 |
| Ours (sorted) | ○ | 27.26 | 0.812 | **0.215** | 200 |

*표 1. MipNeRF360 결과. "왜곡 카메라"는 복잡한 카메라 모델을 지원하는지를 뜻한다. (논문 Table 1에서 일부)*

| 방법 | PSNR↑ | SSIM↑ | LPIPS↓ | FPS↑ |
| --- | --- | --- | --- | --- |
| 3DGS | **23.64** | 0.837 | 0.196 | 476 |
| Ours | 23.21 | 0.841 | 0.178 | 277 |
| StopThePop | 23.15 | 0.837 | 0.189 | **482** |
| 3DGRT | 23.20 | 0.830 | 0.222 | 190 |
| Ours (sorted) | 22.90 | **0.844** | **0.172** | 272 |

*표 2. Tanks & Temples(Truck, Train) 결과. (논문 Table 1에서 일부)*

표에서 읽을 것은 세 가지다.

- **품질은 3DGS와 같은 수준이다.** MipNeRF360의 PSNR은 3DGS, Ours, Ours (sorted)가 모두 27.26이다. SSIM과 LPIPS는 3DGUT 쪽이 조금 낫다.
- **왜곡 카메라를 지원하는 방법 가운데 가장 빠르다.** MipNeRF360에서 Ours는 265 FPS이고, 그다음으로 빠른 3DGRT는 52 FPS다. 약 5배다.
- **3DGS보다는 느리다.** 논문은 3DGS와 비슷한 프레임률이라고 쓰지만(5.1절), 표의 값으로 계산하면 Ours의 FPS는 MipNeRF360에서 3DGS의 약 76%, Tanks & Temples에서 약 58%다. Tanks & Temples에서는 3DGRT와의 차이도 277 대 190으로 줄어든다.

정렬의 효과는 품질 수치만으로는 뚜렷하지 않다. Ours와 Ours (sorted)는 MipNeRF360에서 거의 같고, Tanks & Temples에서는 SSIM과 LPIPS가 좋아지는 대신 PSNR이 23.21에서 22.90으로 내려간다. 논문은 이 차이를 따로 설명하지 않는다.

논문 Table 1이 정렬에 대해 표시하는 것은 popping 여부다. 표의 "Without Popping" 열에서 3DGS와 Ours는 ×, StopThePop·3DGRT·EVER·Ours (sorted)는 ○다. 정렬의 또 다른 쓰임새는 뒤에서 볼 3DGRT와의 호환이다.

### 시간은 어디에서 더 드는가

| 방법 | Preprocess | Duplicate | Sort | Render | Total |
| --- | --- | --- | --- | --- | --- |
| 3DGS | 0.59 | 0.34 | 0.55 | **1.27** | **2.88** |
| Ours | 1.34 | 0.31 | 0.33 | 1.61 | 3.77 |
| StopThePop | **0.57** | **0.27** | **0.14** | 1.83 | 2.94 |
| 3DGRT | / | / | / | 19.24 | 19.24 |
| Ours (sorted) | 1.24 | 0.47 | 0.24 | 2.85 | 4.98 |

*표 3. MipNeRF360에서 한 프레임을 그리는 단계별 시간(ms). Total은 네 단계의 합과 조금 다른데, 논문 표의 값을 그대로 옮겼다. (논문 Table 2)*

늘어난 곳은 두 단계다. Preprocess가 0.59ms에서 1.34ms로, Render가 1.27ms에서 1.61ms로 늘었다. 정렬까지 넣으면 Render는 2.85ms다. 논문은 단계별로 풀이하지 않고, UT 계산과 3D 평가가 렌더링 시간을 늘린다고만 한계에서 밝힌다(7장). 논문에는 없는 추론이지만, 입자마다 점 일곱 개를 투영하는 비용이 Preprocess에, 3D 평가의 비용이 Render에 들어간 것으로 보인다. 그래도 전체는 3.77ms로, 3DGRT가 쓰는 19.24ms의 5분의 1 정도다.

### Fisheye: 전용 Jacobian을 유도한 방법보다 낫다

Scannet++는 fisheye 카메라로 찍은 실내 데이터셋이다. FisheyeGS와 같은 6개 장면을 쓰고, FisheyeGS의 요구에 맞춰 영상을 equidistant fisheye 모델로 변환했다(5.1절). 논문은 각주에서, 3DGUT 자체는 코드 수정 없이 전체 fisheye 모델을 지원한다고 덧붙인다.

| 방법 | PSNR↑ | SSIM↑ | LPIPS↓ | Gaussian 수↓ |
| --- | --- | --- | --- | --- |
| 3DGS† | 22.76 | 0.798 | / | 1.31M |
| FisheyeGS† | 27.86 | 0.897 | / | 1.25M |
| FisheyeGS | 28.15 | 0.901 | 0.261 | 1.07M |
| Ours (sorted) | **29.11** | **0.910** | **0.252** | **0.38M** |

*표 4. Scannet++ 결과. †는 FisheyeGS 논문에서 가져온 값이다. (논문 Table 3)*

3DGS†는 학습 영상의 왜곡을 편 뒤 학습하고 FisheyeGS의 식으로 fisheye 시점을 그린 결과다. 왜곡을 펴면 영상의 많은 부분이 잘려 나가므로 3DGS에 불리한 설정이고, 논문도 그렇게 밝힌다. pinhole에 묶여 있을 때 무엇을 잃는지 보여 주려는 비교다.

눈여겨볼 것은 FisheyeGS와의 비교다. FisheyeGS는 이 카메라 모델 하나를 위해 Jacobian을 따로 유도했다. 3DGUT는 아무 유도 없이 PSNR 0.96, SSIM 0.009를 앞서고, 입자는 1.07M 대신 0.38M만 쓴다. 그림 5는 같은 장면을 두 방법으로 그린 것이다.

![Scannet++에서 FisheyeGS와 3DGUT의 렌더링 비교](/assets/images/notes/e16f0a8c/fig3.png)
*그림 5. Scannet++ 장면의 정답, FisheyeGS, Ours (sorted). 점선 상자는 논문이 표시한 비교 영역이다. (논문 Figure 5)*

발표 때 나는 입자 수의 차이를 이렇게 해석했다. fisheye는 투영이 비선형이므로, 선형 근사를 쓰는 방법은 Gaussian을 많이 넣어 왜곡을 메우게 된다. UT는 투영이 정확하니 적은 Gaussian으로도 표현할 수 있다. 다만 이것은 해석이다. 논문은 입자 수가 왜 줄었는지 설명하지 않고, 원인을 따로 떼어 본 실험도 없다. 3DGUT는 densification 기준도 3DGS와 다르므로(4.4절), 논문만으로는 입자 수의 차이를 투영 방식 하나의 효과라고 단정하기 어렵다.

### Rolling shutter: 센서의 움직임을 투영에 넣는다

rolling shutter 카메라는 영상의 줄마다 찍는 시각이 다르다. 카메라가 움직이면 줄마다 자세가 달라져 물체가 휘어 찍힌다. 그림 6은 3DGRT 논문의 합성 데이터로, 위에서 아래로 읽는 rolling shutter 카메라가 좌우로 움직이며 상자 하나를 찍은 것이다(6.1절).

![rolling shutter 카메라로 찍은 상자를 3DGRT, 3DGUT, 3DGS로 복원한 결과](/assets/images/notes/e16f0a8c/fig4.png)
*그림 6. 왼쪽은 좌우로 움직이는 rolling shutter 카메라가 찍은 프레임들이다. (a) 3DGRT와 (b) Ours (sorted)는 곧은 상자를 복원하고, (c) 3DGS는 형태가 무너진다. (논문 Figure 7)*

시간에 따라 바뀌는 자세를 모델에 넣지 못하는 3DGS는 상자의 형태를 복원하지 못한다. 3DGUT는 센서의 움직임을 투영에 넣어 왜곡 없는 원래 형태를 되찾는다. 그림에 적힌 두 렌더링의 PSNR은 3DGRT가 48.70과 47.03, Ours (sorted)가 48.26과 46.68로 비슷하다.

실제 데이터로는 자율주행 데이터셋 Waymo를 쓴다. 왜곡이 있는 rolling shutter 카메라로 찍은 데이터이고, 3DGRT를 따라 움직이는 물체가 없는 9개 장면을 골랐다. Ours (sorted)는 PSNR 30.16, SSIM 0.900이고 3DGRT는 29.99, 0.897이다(Table 5). 3DGS는 29.83, 0.917이지만, 왜곡을 펴고 rolling shutter를 무시한 영상으로 학습하고 평가한 값이어서 직접 비교할 수 없다고 논문이 밝힌다.

### 투영 자체는 얼마나 정확해졌는가

위의 결과는 모두 최종 영상의 품질이다. 부록 C는 투영 단계만 떼어 본다. 고정된 복원 결과(MipNeRF360 bicycle)에서 입자마다 EWA와 UT로 투영한 2D 분포를, 샘플 500개의 Monte Carlo 기준과 KL divergence로 비교한다. 값이 작을수록 기준에 가깝다.

- **pinhole, 고정 자세**에서는 두 방법의 분포가 거의 같다.
- **fisheye**에서는 UT가 더 정확하다. 이때 EWA는 fisheye용으로 유도한 Jacobian을 쓴 것이다(Figure 12).
- **radial distortion과 rolling shutter**를 키워도 UT의 KL 중앙값은 거의 변하지 않는다. 왜곡 계수 $$k_2$$가 0.0일 때 $$4.4 \times 10^{-3}$$, 0.5일 때 $$4.3 \times 10^{-3}$$이고, rolling shutter의 횡이동이 0.0일 때 $$4.4 \times 10^{-3}$$, 0.35일 때 $$4.6 \times 10^{-3}$$이다(Figure 13).

마지막 비교에는 단서가 있다. 여기서 EWA는 이런 왜곡을 고려하지 않는 3DGS의 Jacobian을 그대로 쓴 것이다. 논문도 radial distortion용 Jacobian은 유도할 수 있겠지만 rolling shutter의 선형화는 간단하지 않다고 적는다. 따라서 Figure 13은 왜곡에 맞춰 Jacobian을 유도한 EWA와의 비교가 아니다. 카메라가 바뀌었는데 아무것도 새로 유도하지 않았을 때 두 방법이 각각 어떻게 되는지를 보여 준다.

## 같은 장면을 splatting과 tracing으로 함께 그린다

렌더링 방식을 3DGRT와 맞추면, 한 방법으로 학습한 장면을 다른 방법으로 그려도 결과가 덜 어긋난다. 논문은 서로 다른 방법으로 학습한 장면을 3DGRT로 렌더링해 이를 확인한다. 예시로 든 한 장면에서, 그림에 적힌 PSNR은 3DGS로 학습한 것이 19.80, StopThePop이 19.26, Ours (sorted)가 25.10이다(Figure 8). 어긋남이 남아 있기는 하지만 셋 가운데 3DGRT와 가장 잘 맞는다(6.2절).

이 호환성이 있어야 섞어 그릴 수 있다. 카메라에서 나가는 primary ray는 rasterization으로 그리고, 반사와 굴절에 필요한 secondary ray만 3DGRT로 추적한다. 순서는 이렇다(6.2절).

1. primary ray가 장면과 만나는 교차점을 모두 구한다.
2. primary ray를 rasterization으로 그리되, 가장 가까운 교차점보다 뒤에 있는 Gaussian hit는 버린다.
3. secondary ray를 계산해 3DGRT로 추적한다.

그림 7의 아래 줄이 이렇게 그린 결과다. 논문 Figure 1도 이 방법으로 복원한 장면에 반사하는 구와 굴절하는 조각상을 넣어 보인다.

![3DGUT로 가능해진 효과: rolling shutter, 강한 렌즈 왜곡, 굴절과 반사](/assets/images/notes/e16f0a8c/fig5.png)
*그림 7. 위는 rolling shutter(왼쪽)와 강한 렌즈 왜곡(오른쪽)을 적용한 렌더링, 아래는 primary ray를 splatting으로, secondary ray를 tracing으로 그려 넣은 굴절과 반사다. (논문 Figure 9)*

위쪽 줄에는 하나 더 눈에 띄는 점이 있다. pinhole 영상으로 학습한 장면도 왜곡이 있는 카메라 모델로 렌더링할 수 있다(6.1절). 렌더링할 때 투영 함수 $$g$$만 바꾸면 되기 때문이다.

## 한계와 남은 질문

논문이 밝힌 한계는 세 가지다(7장).

- **3DGS보다 조금 느리다.** UT 계산과 3D 평가가 렌더링 시간을 늘린다(표 3).
- **왜곡이 크면 투영된 모양이 2D Gaussian에서 벗어난다.** 시그마 점은 정확히 투영되지만, 그 점들로 추정한 타원은 실제 모양과 달라질 수 있다. 그러면 어느 입자가 어느 픽셀에 기여하는지에 대한 근사가 나빠진다.
- **겹친 Gaussian을 정확히 그리지 못한다.** 입자마다 점 하나에서만 응답을 평가하기 때문이다. 논문은 EVER 같은 접근이 실마리가 될 수 있다고 본다.

논문을 다시 대조하면서 확인한, 이 논문만으로는 답하기 어려운 것도 있다.

- **구성 요소별 기여.** 품질 표에서 비교할 수 있는 것은 Ours와 Ours (sorted)뿐이다. 부록의 추가 실험은 kernel 함수의 차수(부록 A)와 투영 정확도(부록 C)를 다루고, UT 투영만 넣은 경우나 3D 평가만 넣은 경우의 품질은 나오지 않는다.
- **섞어 그리기의 정량 평가.** 3DGRT와의 정합은 한 장면의 PSNR(Figure 8)로, 반사와 굴절은 예시 그림으로 보여 준다. 여러 장면에 걸친 수치는 없다.
- **입자 수가 줄어든 이유.** 앞에서 적었듯 Scannet++에서 입자가 절반 이하로 준 원인은 설명되지 않았다.

발표를 준비하며 적어 둔 소감은 세 가지였다. 우선 문제 정의 자체의 난이도가 높은 논문이라고 생각했다. 또 최근 3DGS의 품질을 높이려는 논문 가운데 Gaussian의 계산 근사식을 바꾸는 형태가 많다고 느꼈다(Speedy-Splat, PUP 3D-GS 등). 마지막으로, Gaussian을 그리는 방법에는 rasterization과 ray tracing 두 가지가 있고 각각 장단점이 있는데, 둘을 함께 쓸 수 없었던 문제를 푼 방법론이라고 보았다.

정리하면 이 논문이 바꾼 것은 작다. 3DGS에서 2D Gaussian을 추정하는 함수 하나를 바꾸고, 응답 평가와 정렬을 3DGRT 쪽으로 옮겼다. 그 결과 카메라 모델이 방법 밖으로 빠져나왔고, rasterization과 ray tracing이 같은 장면 표현을 함께 쓸 수 있게 되었다.
