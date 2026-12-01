---
layout: note
title: "Activating More Pixels in Image Super-Resolution Transformer"
date: "2023-12-08 00:00:00 +0900"
categories: [Paper-Review]
note_kind: analysis
use_math: true
comments: true
paper_url: "https://openaccess.thecvf.com/content/CVPR2023/html/Chen_Activating_More_Pixels_in_Image_Super-Resolution_Transformer_CVPR_2023_paper.html"
venue: "CVPR 2023"
description: "창 기반 Transformer가 실제로는 좁은 범위의 픽셀만 쓴다는 관찰에서 출발해, 채널 attention과 겹친 창의 cross-attention으로 그 범위를 넓힌 초해상도 모델 HAT를 정리한다."
tags: ["Super-Resolution", "Transformer", "Attention"]
---

> **한눈에 보기**
>
> - **문제** Transformer 기반 초해상도 모델 SwinIR은 성능이 좋지만, 복원에 실제로 쓰는 입력 픽셀의 범위는 CNN인 RCAN보다 넓지 않다. 창(window) 경계를 따라 중간 특징에 격자 무늬도 생긴다.
> - **아이디어** 창 기반 self-attention 옆에 채널 attention을 나란히 붙이고(HAB), 이웃 창과 겹치는 cross-attention 블록(OCAB)을 더해 더 넓은 범위의 픽셀을 쓰게 한다. 학습에는 같은 과제로 ImageNet에서 먼저 학습하는 same-task pre-training을 더한다.
> - **결과** Urban100에서 사전학습 없이 SwinIR보다 0.48~0.64dB 높다. 사전학습을 더하면 ×2에서 34.81dB로 SwinIR(33.81dB)보다 1dB 높고, 여기에 깊이를 두 배로 늘린 HAT-L은 35.09dB다.

이 글은 2023년 12월 연구실 세미나에서 발표한 자료를 바탕으로, 논문을 다시 대조해 정리한 것이다. CVPR 2023 게재본(본문 8쪽과 참고문헌)을 기준으로 했다. 본문이 보충 자료(supp.)로 미루는 학습 세부 사항과 연산량 비교는 이 글에 넣지 않았다.

## Transformer는 정말 더 넓게 보는가

단일 영상 초해상도(single image super-resolution, SR)는 저해상도(LR) 영상 한 장에서 고해상도(HR) 영상을 복원하는 문제다. 오랫동안 CNN이 주류였고, Transformer가 고수준 비전에서 성공한 뒤로는 저수준 비전에도 들어왔다. 그 가운데 SwinIR이 초해상도에서 큰 폭의 향상을 보였다(1장).

논문은 여기서 질문을 하나 던진다. Transformer가 CNN보다 나은 이유는 무엇인가. 흔한 설명은 self-attention 덕분에 멀리 있는 정보를 쓸 수 있다는 것이다. 저자들은 이 설명을 그대로 믿지 않고 LAM(Local Attribution Map)으로 확인한다. LAM은 초해상도용 기여도 분석 방법으로, 출력의 한 영역을 복원할 때 입력의 어느 픽셀이 크게 기여했는지를 보여 준다. 함께 나오는 DI(diffusion index)는 기여한 픽셀이 얼마나 넓게 퍼져 있는지를 나타내는 값이고, 클수록 넓은 범위를 썼다는 뜻이다(3.1절, Figure 2 캡션). 그림 1이 네 모델에 LAM을 적용한 결과다.

![EDSR, RCAN, SwinIR, HAT의 LAM 결과와 복원 결과 비교](/assets/images/notes/a3f1c27e/fig2.png)
*그림 1. 네 모델의 LAM 결과. 위 줄의 붉은 점이 표시한 영역의 복원에 기여한 입력 픽셀이고, 그 아래 숫자가 DI다. 아래 줄은 복원 결과와 그 영역의 PSNR/SSIM이다. (논문 Figure 2)*

그림 1의 결과는 흔한 설명과 맞지 않는다. DI는 CNN 모델인 EDSR이 4.02, RCAN이 26.42이고 SwinIR은 19.52다. CNN끼리는 더 넓게 보는 RCAN이 EDSR보다 낫다는 상식이 통한다. 그런데 SwinIR은 RCAN보다 좁게 보면서도 이 영역의 PSNR이 더 높다(14.25dB 대 13.23dB). 논문은 이 모순에서 두 가지를 읽어 낸다(3.1절).

- SwinIR은 CNN보다 매핑 능력이 훨씬 강해서, 더 적은 정보로도 더 좋은 결과를 낸다.
- 쓰는 범위가 좁기 때문에 잘못된 무늬를 복원할 수 있고, 더 많은 입력 픽셀을 쓰게 하면 더 나아질 여지가 있다.

서론은 이것을 한 문장으로 줄인다. Transformer는 국소 정보를 모델링하는 능력이 더 강하지만, 쓰는 정보의 범위는 넓혀야 한다. 평균 성능은 SwinIR이 높아도 일부 영상에서는 RCAN보다 못한 결과가 나온다는 관찰도 같은 근거로 든다(1장).

이 관찰은 [Transformer 글](/paper-review/attention-is-all-you-need-5136a365/)의 표 1과 나란히 놓으면 이해가 쉽다. 그 표에서 self-attention의 장점은 어느 두 위치든 한 번에 잇는 것, 곧 최대 경로 길이가 상수라는 점이었다. 하지만 그것은 모든 위치에 attention을 걸 때의 이야기다. SwinIR은 attention을 창 안에서만 계산한다. 원 논문이 긴 입력을 위해 제안만 해 두었던 "이웃만 보는 제한된 self-attention"과 닮은 상황이고, 그 경우 경로 길이는 더 이상 상수가 아니다. 이 연결은 HAT 논문이 직접 한 말은 아니지만, Transformer를 썼다고 해서 멀리 보는 것이 저절로 따라오지 않는 이유를 설명해 준다.

두 번째 관찰은 창의 경계에 관한 것이다. 그림 2처럼 SwinIR의 중간 특징을 그려 보면 창 경계를 따라 격자 모양의 결함(blocking artifact)이 보인다.

![SwinIR과 HAT의 중간 특징 비교. SwinIR에는 격자 모양 결함이 보인다](/assets/images/notes/a3f1c27e/fig3.png)
*그림 2. Urban100 영상 세 장의 중간 특징. 초록 화살표가 SwinIR에서 격자 모양 결함이 보이는 곳이다. "Layer N"은 N번째 층(SwinIR의 RSTB, HAT의 RHAG)을 지난 뒤의 특징을 뜻한다. (논문 Figure 3)*

Swin Transformer는 창을 밀어 가며(shifted window) 이웃 창 사이를 잇는다. 논문은 그림 2의 결함이 창 분할에서 나온 것이고, 창을 미는 것만으로는 창 사이의 연결을 만들기에 충분하지 않다는 신호라고 본다(3.1절). 정리하면 문제는 둘이다. 복원에 쓰는 픽셀의 범위가 좁고, 창과 창 사이의 정보 교환이 약하다.

## 핵심 아이디어: 세 군데에서 범위를 넓힌다

HAT(Hybrid Attention Transformer)는 SwinIR의 틀을 유지하면서 정보를 가져오는 범위를 세 군데에서 넓힌다. 결과부터 보면 그림 1의 맨 오른쪽 열이다. 같은 영역에서 HAT의 DI는 32.32로 네 모델 가운데 가장 크고, PSNR도 17.88dB로 SwinIR의 14.25dB보다 높다. 그림 3은 세 장치가 각각 어디에서 정보를 가져오는지를 나란히 놓은 것이다.

![HAT의 세 장치가 정보를 가져오는 범위 비교](/assets/images/notes/a3f1c27e/diagram1.svg)
*그림 3. 왼쪽은 창 안의 픽셀끼리만 계산하는 self-attention, 가운데는 채널 가중치를 특징 전체에서 구하는 채널 attention 블록, 오른쪽은 query보다 큰 창에서 key와 value를 가져오는 겹친 cross-attention이다. (직접 그림, 논문 3.2.2절과 3.2.3절을 옮김)*

- **창을 키운다.** self-attention을 계산하는 창의 크기를 16으로 둔다. SwinIR에서 창 크기 8과 16을 비교한 실험이 근거다. 가장 단순한 방법이다.
- **채널 attention을 나란히 붙인다.** 채널 attention은 가중치를 계산할 때 전역 정보를 쓴다. 논문은 Figure 2를 가리키며 채널 attention을 쓰면 더 많은 픽셀이 활성화된다고 말한다(3.2.2절). 그림 1에서 채널 attention을 쓰는 RCAN의 DI가 EDSR보다 훨씬 큰 것을 두고 하는 말로 읽힌다. 이것을 self-attention과 한 블록 안에 나란히 둔 것이 HAB(Hybrid Attention Block)다.
- **이웃 창과 겹쳐서 본다.** query는 원래 창에서, key와 value는 그보다 큰 창에서 가져오는 cross-attention을 둔다. 이것이 OCAB(Overlapping Cross-Attention Block)다.

여기에 학습 전략이 하나 더해진다. 목표 과제와 같은 과제를 큰 데이터로 먼저 학습하는 same-task pre-training이다. 구조 이야기를 마친 뒤에 따로 다룬다.

## 전체 구조

전체 틀은 SwinIR, RCAN 같은 기존 모델과 같은 세 부분이다(3.2.1절). 그림 4의 맨 윗줄이 그 흐름이다.

![HAT의 전체 구조와 RHAG, HAB, OCAB, CAB의 구성](/assets/images/notes/a3f1c27e/fig1.png)
*그림 4. 맨 위가 전체 구조다. 가운데 줄은 RHAG와 HAB, 아래 줄은 OCAB와 CAB의 내부다. (논문 Figure 4)*

- **얕은 특징 추출** 입력 $$I_{LR} \in \mathbb{R}^{H \times W \times C_{in}}$$에 합성곱 한 층을 적용해 $$F_0 \in \mathbb{R}^{H \times W \times C}$$를 얻는다. $$C_{in}$$은 입력의 채널 수, $$C$$는 중간 특징의 채널 수다.
- **깊은 특징 추출** RHAG(Residual Hybrid Attention Group) 여러 개와 3×3 합성곱 한 층을 지난다. 그 결과 $$F_D$$에 $$F_0$$를 더하는 전역 잔차 연결이 있다.
- **영상 복원** pixel-shuffle로 해상도를 올려 HR 영상을 만든다. 손실은 $$L_1$$ 하나만 쓴다.

RHAG 하나는 HAB 여러 개, OCAB 하나, 3×3 합성곱 한 층으로 이루어지고 잔차 연결로 감싸여 있다. 기본 모델은 RHAG 수와 HAB 수를 모두 6으로 둔다(4.1절). RHAG 하나에 HAB가 6개라는 뜻으로 읽힌다. 그렇다면 OCAB는 HAB 여섯 개마다 한 번 들어가는 셈이다.

토큰을 만드는 방식도 짚어 둘 만하다. HAT는 SwinIR을 따라 패치 크기를 1로 둔다. 픽셀 하나가 토큰 하나다(3.2.2절). [ViT 글](/paper-review/an-image-is-worth-16x16-words-transformers-f-19844b4b/)에서 본 토큰 수 $$N = HW/P^2$$에 $$P = 1$$을 넣으면 토큰 수는 픽셀 수 $$HW$$가 된다. 영상 전체에 attention을 걸면 층당 복잡도 $$O(n^2 \cdot d)$$의 $$n$$이 $$HW$$가 되므로, 창으로 나누어 계산하는 것은 사실상 피하기 어려운 선택이다. 이 계산은 HAT 논문에 나오지 않지만, 왜 "창 안에서만 본다"는 제약을 안고 시작하는지를 설명해 준다.

## HAB: self-attention 옆에 채널 attention을 나란히

HAB는 표준 Swin Transformer 블록에 CAB(Channel Attention Block)를 끼워 넣은 것이다. 첫 LayerNorm 뒤에서 창 기반 self-attention과 CAB가 같은 입력을 받아 나란히 계산되고, 두 결과가 더해진다(3.2.2절, 식 1).

$$
X_N = \mathrm{LN}(X)
$$

$$
X_M = \mathrm{(S)W\text{-}MSA}(X_N) + \alpha\,\mathrm{CAB}(X_N) + X
$$

$$
Y = \mathrm{MLP}(\mathrm{LN}(X_M)) + X_M
$$

$$X$$는 블록의 입력, $$Y$$는 출력이고 $$X_N$$, $$X_M$$은 중간 특징이다. LN은 LayerNorm, MLP는 다층 퍼셉트론이다. $$\alpha$$는 CAB의 출력에 곱하는 작은 상수로, 실험에서는 0.01을 쓴다.

**(S)W-MSA.** W-MSA는 창 기반 multi-head self-attention이고, SW-MSA는 창을 밀어서 계산하는 것이다. "(S)"는 연속한 HAB에서 간격을 두고 SW-MSA가 쓰인다는 표기다. 크기 $$H \times W \times C$$인 특징을 $$M \times M$$ 크기의 창 $$HW/M^2$$개로 나누고, 창마다 따로 self-attention을 계산한다.

$$
\mathrm{Attention}(Q, K, V) = \mathrm{SoftMax}\left(\frac{QK^{\top}}{\sqrt{d}} + B\right)V
$$

$$Q$$, $$K$$, $$V$$는 창 하나의 특징($$M^2$$개 토큰)을 선형 변환해 얻은 query, key, value 행렬이고, $$d$$는 query와 key의 차원이다. [Transformer 글](/paper-review/attention-is-all-you-need-5136a365/)의 scaled dot-product attention과 같은 식에 $$B$$ 하나가 더해졌다. $$B$$는 상대 위치 인코딩(relative position encoding)이다. 위치 정보를 입력에 더하던 원래 Transformer와 달리 여기서는 attention 점수에 직접 더한다. $$B$$를 구하는 방법은 논문이 풀어 쓰지 않고 인용으로 넘긴다(식 2). 창을 미는 크기는 창 크기의 절반이다.

**CAB.** CAB는 합성곱 두 층과 그 사이의 GELU, 그리고 채널 attention(CA) 모듈로 이루어진다. Transformer 구조는 토큰 임베딩에 채널을 많이 쓰기 때문에, 같은 폭으로 합성곱을 하면 연산 비용이 크다. 그래서 첫 합성곱에서 채널 수를 $$C/\beta$$로 줄였다가 둘째 합성곱에서 $$C$$로 되돌린다(3.2.2절). 기본 설정 $$C = 180$$, $$\beta = 3$$을 넣으면 180 → 60 → 180이다. 그다음의 CA는 RCAN의 표준 모듈을 쓰고, 채널별 특징의 크기를 다시 조정한다. 그림 4의 범례대로 읽으면 전역 풀링(global pooling), 합성곱, 활성 함수, 합성곱, sigmoid를 차례로 거쳐 가중치를 만들고, 그것을 원래 특징에 곱한다. 가중치를 만들 때 전역 풀링을 거치므로, 창 안에 갇힌 self-attention과 달리 전역 정보가 들어온다.

**왜 α를 곱하는가.** 논문은 CAB와 self-attention이 최적화와 시각 표현에서 충돌할 수 있어서, 이를 피하려고 CAB 출력에 작은 상수를 곱한다고 설명한다(3.2.2절). 충돌이 구체적으로 무엇인지는 풀어 쓰지 않는다. 뒤의 실험에서 $$\alpha$$가 작을수록 성능이 좋다는 결과가 이 설명의 근거다.

## OCAB: 이웃 창과 겹쳐서 보는 cross-attention

OCAB는 창 사이의 연결을 직접 만들기 위한 블록이다. 틀은 Swin Transformer 블록과 같고, self-attention 자리에 OCA(Overlapping Cross-Attention) 층이 들어간다(3.2.3절). 차이는 그림 5에서 보듯 query와 key·value를 자르는 창의 크기가 서로 다르다는 데 있다.

![표준 창 분할과 겹친 창 분할의 비교](/assets/images/notes/a3f1c27e/fig4.png)
*그림 5. 왼쪽은 query를 자르는 표준 창 분할, 오른쪽은 key와 value를 자르는 겹친 창 분할이다. 그림은 M = 4, γ = 0.5인 예시다. (논문 Figure 5)*

입력 특징에서 투영한 $$X_Q$$, $$X_K$$, $$X_V$$가 있을 때, $$X_Q$$는 겹치지 않는 $$M \times M$$ 창 $$HW/M^2$$개로 나눈다. $$X_K$$와 $$X_V$$는 같은 개수의, 서로 겹치는 $$M_o \times M_o$$ 창으로 펼친다.

$$
M_o = (1 + \gamma) \times M
$$

$$\gamma$$는 겹치는 정도를 정하는 상수다. 논문의 비유를 빌리면, 표준 창 분할은 커널 크기와 보폭(stride)이 모두 $$M$$인 슬라이딩이고, 겹친 창 분할은 커널 크기가 $$M_o$$이고 보폭은 그대로 $$M$$인 슬라이딩이다. 창의 개수는 같고 창 하나가 덮는 넓이만 커진다. 가장자리에서 크기를 맞추기 위해 $$\gamma M / 2$$만큼 0으로 채운다. attention은 식 2와 같은 방식으로 계산하고, 상대 위치 편향 $$B$$도 함께 쓴다.

기본 설정인 $$M = 16$$, $$\gamma = 0.5$$를 넣으면 $$M_o = 24$$다. 그림 6은 이 값으로 창 하나에서 일어나는 일을 (S)W-MSA와 비교한 것이다.

![창 안의 self-attention과 겹친 cross-attention에서 query, key, value가 나오는 창의 크기 비교](/assets/images/notes/a3f1c27e/diagram2.svg)
*그림 6. 기본 설정에서 (S)W-MSA는 256개 토큰이 서로를 보고, OCA는 query 256개가 주변까지 포함한 576개의 key·value를 본다. (직접 그림, 식 3에 4.1절의 설정값을 넣어 계산)*

이 구조를 cross-attention이라 부르는 이유는 Transformer의 용어로 보면 분명하다. [Transformer 글](/paper-review/attention-is-all-you-need-5136a365/)에서 attention을 쓰는 세 곳의 차이는 $$Q$$, $$K$$, $$V$$를 어디에서 가져오는가였다. self-attention은 셋이 같은 곳에서 나오고, encoder-decoder attention은 query만 다른 곳에서 나온다. 발표에서도 배경으로 먼저 짚었던 구분이다. OCA는 그 중간쯤에 있다. 셋 다 같은 특징에서 나오지만, key와 value가 query보다 넓은 영역에서 나온다. 논문의 표현으로는 query가 더 큰 영역에서 쓸모 있는 정보를 가져올 수 있게 한 것이다(3.2.3절).

겹친 창 분할 자체는 다른 연구(MOA)에도 있다. 논문은 차이를 이렇게 구분한다. MOA는 창 하나를 토큰 하나로 삼아 전역 attention을 계산하고, OCA는 픽셀을 토큰으로 삼아 창 안에서 cross-attention을 계산한다(3.2.3절).

## 같은 과제로 먼저 학습하기

저수준 비전에서도 사전학습이 도움이 된다는 것은 앞선 연구가 보였다. IPT는 잡음 제거, 비 제거, 초해상도 같은 여러 과제를 함께 써서 사전학습하고, EDT는 한 과제의 여러 열화 수준을 함께 쓴다. 둘 다 여러 과제를 묶는 방식이다. HAT는 더 단순한 길을 택한다. ×4 초해상도 모델이 목표라면 ImageNet에서 ×4 초해상도를 먼저 학습하고, DF2K에서 미세조정한다(3.3절).

논문의 주장은 사전학습의 효과가 과제를 어떻게 섞느냐보다 데이터의 규모와 다양성에 더 달려 있다는 것이다. 서론은 그 배경으로 Transformer에는 CNN과 같은 귀납적 편향(inductive bias)이 없어서 대규모 사전학습이 중요하다는 점을 든다(1장). [ViT 글](/paper-review/an-image-is-worth-16x16-words-transformers-f-19844b4b/)에서 본, 대규모 학습이 귀납적 편향을 이긴다는 결론을 초해상도로 옮겨 온 셈이다.

실용적인 조건도 두 가지 적혀 있다. 사전학습은 충분히 오래 해야 하고, 미세조정은 작은 학습률로 해야 한다. 논문은 Transformer가 일반적인 지식을 배우는 데 더 많은 데이터와 반복이 필요하고, 미세조정에서는 특정 데이터셋에 과적합하지 않도록 학습률을 낮춰야 하기 때문이라고 본다(3.3절).

## 실험: 무엇이 얼마나 기여하는가

학습 데이터는 DF2K(DIV2K + Flickr2K)다. DIV2K만 쓰면 과적합한다고 한다. 사전학습에는 ImageNet을 쓴다. 구조는 깊이와 폭을 SwinIR과 같게 맞췄다. 채널 수 180, attention head 6개, 창 크기 16이고, 새로 넣은 모듈의 값은 $$\alpha = 0.01$$, $$\beta = 3$$, $$\gamma = 0.5$$다. HAT-L은 RHAG를 6개에서 12개로 늘린 큰 모델이고, HAT-S는 채널 수를 144로 줄이고 CAB에 depth-wise 합성곱을 쓴 작은 모델이다. 평가는 Set5, Set14, BSD100, Urban100, Manga109에서 Y 채널의 PSNR과 SSIM으로 한다(4.1절).

### 창을 키우는 것만으로도 달라진다

새 모듈의 영향을 빼기 위해, 창 크기 실험은 SwinIR에서 직접 했다(4.2절).

| 창 크기 | Set5 | Set14 | BSD100 | Urban100 | Manga109 |
| --- | --- | --- | --- | --- | --- |
| 8 × 8 | 32.88 | 29.09 | 27.92 | 27.45 | 32.03 |
| 16 × 16 | **32.97** | **29.12** | **27.95** | **27.81** | **32.15** |

*표 1. SwinIR에서 창 크기만 바꾼 결과, PSNR(dB). (논문 Table 1)*

다섯 데이터셋에서 모두 오르지만 폭은 고르지 않다. Urban100이 0.36dB로 가장 크고, 나머지는 0.03~0.12dB다. 논문의 정성 비교(Figure 6)에서도 같은 영역의 DI가 창 크기 8일 때 16.66, 16일 때 34.44로 커지고, 그 영역의 PSNR은 20.19dB에서 21.85dB로 오른다. 이 결과에 따라 HAT는 창 크기 16을 기본값으로 쓴다. 표 1에는 배율이 적혀 있지 않은데, 8 × 8 행의 값은 뒤에 나올 ×4 비교표의 SwinIR 행과 Set5(32.92)를 빼고 모두 같다.

### OCAB와 CAB

두 모듈의 효과는 Urban100 ×4에서 쟀다(4.3절).

| 구성 | OCAB | CAB | PSNR (dB) |
| --- | --- | --- | --- |
| Baseline | ✗ | ✗ | 27.81 |
| OCAB만 | ✓ | ✗ | 27.91 |
| CAB만 | ✗ | ✓ | 27.91 |
| 둘 다 | ✓ | ✓ | **27.97** |

*표 2. OCAB와 CAB의 ablation, Urban100 ×4. (논문 Table 2)*

각각 0.1dB씩 올리고, 함께 쓰면 baseline보다 0.16dB 높다. 그림 7은 같은 네 구성의 LAM이다.

![Baseline, OCAB만, CAB만, 둘 다 쓴 모델의 LAM 결과 비교](/assets/images/notes/a3f1c27e/fig5.png)
*그림 7. 네 구성의 LAM과 복원 결과. DI는 23.78, 23.93, 25.31, 27.06으로 커진다. (논문 Figure 7)*

논문의 설명은 이렇다. OCAB를 넣으면 쓰는 픽셀의 범위가 넓어지고, CAB를 넣으면 거의 영상 전체로 퍼진다. 둘 다 쓴 모델의 DI가 가장 높다(4.3절). 다만 이 예시에서 PSNR은 OCAB만 쓴 모델(16.94dB)이 둘 다 쓴 모델(16.53dB)보다 높다. 논문도 이 점을 밝히면서, 둘 다 쓴 모델이 SSIM은 가장 높고(0.8599) 무늬를 가장 선명하게 복원한다고 덧붙인다. DI가 크다고 해서 그 영역의 PSNR이 늘 따라 오르는 것은 아니라는 뜻이기도 하다.

CAB 안의 설계도 따로 확인했다. 채널 attention(CA)을 빼면 27.92dB / 0.8362, 넣으면 27.97dB / 0.8367로 0.05dB 차이다(Table 3). CAB 출력에 곱하는 $$\alpha$$는 작을수록 좋았다.

| $$\alpha$$ | 0 | 1 | 0.1 | 0.01 |
| --- | --- | --- | --- | --- |
| PSNR (dB) | 27.81 | 27.86 | 27.90 | **27.97** |

*표 3. CAB의 가중치 α에 따른 PSNR. α = 0은 CAB를 쓰지 않는 경우다. (논문 Table 4)*

CAB를 그대로 더하면($$\alpha = 1$$) 0.05dB밖에 오르지 않고, 100분의 1로 줄여 더해야 0.16dB가 오른다. 논문은 이것을 CAB와 self-attention 사이에 최적화 문제가 있을 수 있고, 작은 가중치가 이를 눌러 준다는 신호로 읽는다(4.3절).

OCAB의 겹침 비율 $$\gamma$$는 0.5에서만 효과가 뚜렷했다.

| $$\gamma$$ | 0 | 0.25 | 0.5 | 0.75 |
| --- | --- | --- | --- | --- |
| PSNR (dB) | 27.85 | 27.81 | **27.91** | 27.86 |

*표 4. OCAB의 겹침 비율 γ에 따른 PSNR. γ = 0은 겹치지 않는 표준 Transformer 블록이다. (논문 Table 5)*

0.25와 0.75에서는 이득이 없거나 오히려 떨어진다. 논문은 겹치는 크기가 맞지 않으면 이웃 창 사이의 상호작용에 도움이 되지 않는다고만 정리하고, 왜 0.5여야 하는지는 설명하지 않는다(4.3절).

세 표를 맞대어 읽을 때 조심할 점이 있다. 표 3에서 $$\alpha = 0$$의 값 27.81dB는 표 2의 baseline과 같고, OCAB만 넣은 27.91dB와는 다르다. 표 4에서 $$\gamma = 0.5$$의 값 27.91dB는 표 2의 "OCAB만"과 같다. 각 실험에서 다른 모듈이 켜져 있었는지는 본문에 적혀 있지 않아서, 세 표의 숫자를 한 줄로 이어 붙여 해석하기는 어렵다.

### 기존 모델과의 비교

| 모델 | Set5 | Set14 | BSD100 | Urban100 | Manga109 |
| --- | --- | --- | --- | --- | --- |
| RCAN | 32.63 | 28.87 | 27.77 | 26.82 | 31.22 |
| SwinIR | 32.92 | 29.09 | 27.92 | 27.45 | 32.03 |
| EDT | 32.82 | 29.09 | 27.91 | 27.46 | 32.05 |
| HAT-S | 32.92 | 29.15 | 27.97 | 27.87 | 32.35 |
| HAT | 33.04 | 29.23 | 28.00 | 27.97 | 32.48 |
| EDT† | 33.06 | 29.23 | 27.99 | 27.75 | 32.39 |
| HAT† | 33.18 | 29.38 | 28.05 | 28.37 | 32.87 |
| HAT-L† | **33.30** | **29.47** | **28.09** | **28.60** | **33.09** |

*표 5. ×4 초해상도의 PSNR(dB). †는 ImageNet 사전학습을 쓴 모델이다. RCAN은 DIV2K, 나머지는 DF2K로 학습했다. (논문 Table 6에서 일부)*

읽을 때 구분할 것이 몇 가지 있다.

- **사전학습 없이도 앞선다.** HAT는 세 배율에 걸쳐 Urban100에서 SwinIR보다 0.48~0.64dB, Manga109에서 0.34~0.45dB 높다. 사전학습을 쓴 것끼리 비교해도 HAT†가 Urban100의 세 배율 모두에서 EDT†보다 0.5dB 넘게 높다(4.4절).
- **"1dB"는 사전학습을 더한 값이다.** 초록은 기존 최고 성능보다 1dB 넘게 높다고 쓴다. 표에서 1dB에 이르는 차이는 사전학습을 쓴 HAT†나 HAT-L†를 사전학습 없는 SwinIR과 비교할 때 나온다. Urban100 ×2에서 HAT†는 34.81dB, HAT-L†는 35.09dB이고 SwinIR은 33.81dB다. 사전학습 없는 HAT와 SwinIR의 차이는 가장 큰 곳(Urban100 ×2)에서 0.64dB다. 논문 Figure 1의 막대 그래프도 값을 Table 6과 맞춰 보면 사전학습을 쓴 HAT와 쓰지 않은 SwinIR을 나란히 놓은 것이다.
- **차이는 Urban100에 몰려 있다.** 표 5에서 HAT와 SwinIR의 차이는 Urban100 0.52dB, Manga109 0.45dB인데, Set5는 0.12dB, BSD100은 0.08dB다. 논문은 Urban100에 구조적이고 반복되는 무늬가 많아서, 쓰는 범위가 넓어질 때 복원에 쓸 만한 픽셀이 더 많이 들어오기 때문이라고 설명한다(4.4절).
- **작은 모델도 앞선다.** HAT-S는 SwinIR보다 파라미터가 적고 연산량은 비슷하다고 하는데, Urban100 ×4에서 27.87dB로 0.42dB 높다. 연산량의 자세한 비교는 보충 자료에 있다.

### 사전학습 전략

같은 HAT에 EDT 방식(여러 관련 과제)과 same-task 방식을 각각 적용해 비교했다. 둘 다 ImageNet 전체로 사전학습하고 DF2K로 미세조정한 ×4 결과다(4.5절).

| 전략 | 단계 | Set5 | Set14 | Urban100 |
| --- | --- | --- | --- | --- |
| 여러 관련 과제 | 사전학습 | 32.94 | 29.17 | 28.05 |
| 여러 관련 과제 | 미세조정 | 33.06 | 29.33 | 28.21 |
| Same-task | 사전학습 | 33.02 | 29.20 | 28.11 |
| Same-task | 미세조정 | **33.07** | **29.34** | **28.28** |

*표 6. 두 사전학습 전략의 PSNR(dB), ×4. (논문 Table 7)*

same-task 쪽이 두 단계 모두에서 높다. 논문은 여러 과제를 섞는 사전학습이 특정 열화에 대한 복원 성능을 오히려 해칠 수 있다고 해석한다. 다만 미세조정 뒤의 차이는 0.01~0.07dB로 작다. 논문이 이 전략의 장점으로 먼저 드는 것도 더 단순하다는 점이다(3.3절).

사전학습의 효과는 모델에 따라 달랐다. SRResNet(1.5M), RRDBNet(16.7M), SwinIR(11.9M), HAT(20.8M)에 same-task pre-training을 적용했을 때의 향상 폭은 Urban100 ×4에서 차례로 +0.09, +0.30, +0.38, +0.40dB다(Figure 9). 논문이 여기서 읽는 것은 세 가지다. 같은 종류의 모델에서는 클수록 사전학습의 이득이 크다. SwinIR은 RRDBNet보다 파라미터가 적은데도 이득이 더 커서, Transformer가 더 많은 데이터를 필요로 한다는 점을 시사한다. HAT의 이득이 가장 크다(4.5절).

## 한계와 남은 질문

논문은 한계를 따로 적지 않는다. 결론은 제안한 것과 결과의 요약으로 끝난다(5장). 아래는 본문의 표와 그림만으로는 답할 수 없는 것들이다.

- **향상의 몫.** 표 2의 baseline 27.81dB는 표 1에서 창을 16으로 키운 SwinIR의 Urban100 값과 같다. 논문이 baseline의 구성을 따로 적지는 않지만, 같은 모델이라고 보면 Urban100 ×4에서 SwinIR과 HAT의 차이 0.52dB는 창 크기에서 온 0.36dB(27.45 → 27.81)와 두 모듈에서 온 0.16dB(27.81 → 27.97)로 나뉜다. 새로 제안한 모듈보다 창을 키운 효과가 더 크다는 뜻이 된다. 이것은 논문의 숫자를 이어 붙인 추론이고, 논문이 직접 한 분해는 아니다.
- **LAM 근거의 범위.** 넓게 볼수록 좋다는 주장의 직접 근거는 LAM 그림들인데, 본문의 그림은 모두 영상 한 장의 한 영역이다. 데이터셋 전체에서 DI를 평균한 값은 본문에 없다. 그림 7처럼 DI가 가장 큰 모델의 PSNR이 가장 높지 않은 예도 있다.
- **비용.** HAT의 파라미터는 20.8M으로 SwinIR의 11.9M보다 많다(4.5절). 창을 16으로 키우고 key·value 창을 24로 넓힌 데 따르는 연산량과 메모리는 본문에 없고, 보충 자료로 미뤄져 있다.
- **작은 차이의 의미.** ablation의 차이는 0.05~0.16dB이고 사전학습 전략의 차이는 0.01~0.07dB다. 반복 실행이나 분산은 보고되지 않았다.
- **설명되지 않은 선택.** $$\alpha$$가 작아야 하는 이유(충돌이 무엇인지)와 $$\gamma$$가 0.5여야 하는 이유는 실험 결과로만 제시된다.

그래도 논문의 뼈대는 분명하다. Transformer라서 멀리 본다는 통념을 LAM으로 확인해 보니 그렇지 않았고, 그 좁은 범위를 창 크기, 채널 attention, 겹친 cross-attention으로 넓혔더니 성능이 올랐다. 방법보다 먼저 "기존 모델이 실제로 무엇을 보고 있는가"를 재 본 것이 이 논문의 출발점이다.
