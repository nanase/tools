/* ピアノのまわりの空気を伝わる音の計算（3 次元の差分法）。相反定理を使い、聴く位置から出した音が響板の上下の面に届く波形を求める。
 * 空気の中は 2 つの配列だけで進め、物や端に触れる点だけ係数を持つ。
 *
 *   air <物の形> <nx ny nz> <格子の間隔 m> <刻みの数> <音源の ix iy iz> <記録する点> <点の数> <出力> <山の半分の長さ s> <間引き> <スレッドの数> <床 1/0>
 */
#include <math.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>

#define PI 3.14159265358979323846
#define AT(i, j, k) (((i) * Y + (j)) * Z + (k))

/* 面が吸う割合: 床・物の面・開いた端（音が出ていく） */
static const double FLOOR = .015, WALL = .012, OPEN = 1;

typedef struct {
  int k;
  float a, b, d;
} Edge;

static long nx, ny, nz, Y, Z;
static float *now, *old;
static long *start;
static Edge *edge;
static int threads, steps, every, half;
static long most, points, source;
static int *spot;
static float *out;
static double push, dt;

static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t turn = PTHREAD_COND_INITIALIZER;
static int waiting, round_;

/* 全部のスレッドがそろうまで待つ。最後の 1 つが last を実行する */
static void meet(int n, void (*last)(int)) {
  pthread_mutex_lock(&lock);
  int r = round_;
  if (++waiting == threads) {
    last(n);
    waiting = 0;
    round_++;
    pthread_cond_broadcast(&turn);
  } else
    while (r == round_) pthread_cond_wait(&turn, &lock);
  pthread_mutex_unlock(&lock);
}

/* 1 つの刻みの終わり: 音源を足し、配列を入れ替え、響板の上下の音圧を記録する */
static void finish(int n) {
  if (n <= 2 * half) {
    double t = (double)n / (2 * half), slope = sin(2 * PI * t) * 2 * PI / (2 * half) / (2 * half * dt / 2) / dt * .5;
    old[source] += push * slope;
  }
  float *r = old;
  old = now;
  now = r;
  if (n % every == 0 && n / every < steps / every)
    for (long e = 0; e < points; e++)
      out[(size_t)(n / every) * points + e] = now[AT(spot[3 * e] + 1, spot[3 * e + 1] + 1, spot[3 * e + 2] + 1)];
}

static void *work(void *arg) {
  long th = (long)arg, i0 = nx * th / threads, i1 = nx * (th + 1) / threads;
  float *tmp = malloc((most + 1) * sizeof(float));
  const float t3 = 1 / 3.f;
  for (int n = 0; n < steps; n++) {
    for (long i = i0; i < i1; i++)
      for (long j = 0; j < ny; j++) {
        float *restrict R = old + AT(i + 1, j + 1, 1);
        const float *P = now + AT(i + 1, j + 1, 1);
        long a = start[i * ny + j], b = start[i * ny + j + 1];
        for (long e = a; e < b; e++) {
          long k = edge[e].k;
          tmp[e - a] = edge[e].a * P[k] - edge[e].b * R[k] +
                       edge[e].d * (P[k - 1] + P[k + 1] + P[k - Z] + P[k + Z] + P[k - Y * Z] + P[k + Y * Z]);
        }
        for (long k = 0; k < nz; k++)
          R[k] = t3 * (P[k - 1] + P[k + 1] + P[k - Z] + P[k + Z] + P[k - Y * Z] + P[k + Y * Z]) - R[k];
        for (long e = a; e < b; e++) R[edge[e].k] = tmp[e - a];
      }
    meet(n, finish);
  }
  free(tmp);
  return 0;
}

static void *load(const char *path, size_t size) {
  void *p = malloc(size);
  FILE *f = fopen(path, "rb");
  if (!p || !f || fread(p, 1, size, f) != size) {
    fprintf(stderr, "%s を読めない\n", path);
    exit(1);
  }
  fclose(f);
  return p;
}

int main(int argc, char **v) {
  if (argc != 17) return 2;
  nx = atol(v[2]), ny = atol(v[3]), nz = atol(v[4]);
  double dx = atof(v[5]), width = atof(v[13]);
  steps = atoi(v[6]);
  points = atol(v[11]);
  every = atoi(v[14]), threads = atoi(v[15]);
  int floor_ = atoi(v[16]);
  unsigned char *solid = load(v[1], nx * ny * nz);
  spot = load(v[10], points * 3 * sizeof(int));
  Y = ny + 2, Z = nz + 2;
  long N = (nx + 2) * Y * Z;
  now = calloc(N, sizeof(float)), old = calloc(N, sizeof(float));
  const double lam = 1 / sqrt(3.), l2 = 1 / 3., c = 343, rho = 1.2;
  dt = lam * dx / c;

  /* 物・床・端に触れる点の係数 */
  start = malloc((nx * ny + 1) * sizeof(long));
  long cap = 0, n = 0;
  static const int SIDE[6][3] = {{-1, 0, 0}, {1, 0, 0}, {0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}};
  for (long i = 0; i < nx; i++)
    for (long j = 0; j < ny; j++) {
      start[i * ny + j] = n;
      for (long k = 0; k < nz; k++) {
        if (n + 1 >= cap) edge = realloc(edge, (cap = cap ? cap * 2 : 1 << 20) * sizeof(Edge));
        if (solid[(i * ny + j) * nz + k]) {
          edge[n++] = (Edge){(int)k, 0, 0, 0};
          continue;
        }
        int free_ = 0;
        double lost = 0;
        for (int e = 0; e < 6; e++) {
          long a = i + SIDE[e][0], g = j + SIDE[e][1], h = k + SIDE[e][2];
          if (h < 0) lost += floor_ ? FLOOR : OPEN;
          else if (a < 0 || g < 0 || a >= nx || g >= ny || h >= nz) lost += OPEN;
          else if (solid[(a * ny + g) * nz + h]) lost += WALL;
          else free_++;
        }
        if (free_ == 6) continue;
        double s = 1 / (1 + lam * lost / 2);
        edge[n++] = (Edge){(int)k, (2 - l2 * free_) * s, (1 - lam * lost / 2) * s, l2 * s};
      }
    }
  start[nx * ny] = n;
  free(solid);
  for (long i = 0; i < nx * ny; i++)
    if (start[i + 1] - start[i] > most) most = start[i + 1] - start[i];

  out = calloc((size_t)points * (steps / every), sizeof(float));
  push = rho * c * c * dt * dt / (dx * dx * dx);
  source = AT(atol(v[7]) + 1, atol(v[8]) + 1, atol(v[9]) + 1);
  half = (int)(width / dt + .5);
  pthread_t t[64];
  if (threads > 64) threads = 64;
  for (long i = 1; i < threads; i++) pthread_create(&t[i], 0, work, (void *)i);
  work(0);
  for (long i = 1; i < threads; i++) pthread_join(t[i], 0);
  FILE *f = fopen(v[12], "wb");
  if (!f || fwrite(out, sizeof(float), (size_t)points * (steps / every), f) != (size_t)points * (steps / every)) return 1;
  return fclose(f);
}
