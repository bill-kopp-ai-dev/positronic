#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <openssl/evp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/random.h>
#include <sys/stat.h>
#include <unistd.h>

/* Linux dirfd boundary for the Bun launcher. Never resolve a destination
 * through an absolute pathname after opening its parents. No privilege needed. */
static int parents[PATH_MAX];
static char *names[PATH_MAX];
static int count;

static void fail(const char *message) {
  fprintf(stderr, "positronic seed: %s (%s)\n", message, strerror(errno));
  exit(73);
}

static void safe(int fd, int directory) {
  struct stat st;
  if (fstat(fd, &st)) fail("cannot inspect destination");
  if ((directory ? !S_ISDIR(st.st_mode) : !S_ISREG(st.st_mode)) ||
      st.st_uid != geteuid() || st.st_gid != getegid() ||
      (st.st_mode & (directory ? 0022 : 0077))) {
    errno = EPERM;
    fail("unsafe owner, type or permissions; prepare the destination explicitly");
  }
}

static void unchanged(void) {
  for (int i = 1; i < count; i++) {
    struct stat opened, current;
    if (fstat(parents[i], &opened) ||
        fstatat(parents[i - 1], names[i], &current, AT_SYMLINK_NOFOLLOW) ||
        !S_ISDIR(current.st_mode) || opened.st_ino != current.st_ino ||
        opened.st_dev != current.st_dev) {
      errno = ESTALE;
      fail("ancestor changed during seed");
    }
  }
}

static int descend(char *path, int private) {
  char *save = NULL;
  char *part = strtok_r(path, "/", &save);
  for (; part; part = strtok_r(NULL, "/", &save)) {
    if (!strcmp(part, ".") || !strcmp(part, "..") || count >= PATH_MAX) {
      errno = EINVAL;
      fail("invalid destination path");
    }
    int parent = parents[count - 1];
    int created = mkdirat(parent, part, 0700);
    if (created && errno != EEXIST) fail("cannot create directory");
    if (!created && fsync(parent)) fail("cannot sync new directory");
    int fd = openat(parent, part, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (fd < 0) fail("directory is missing, not a directory or a symlink");
    parents[count] = fd;
    names[count++] = part;
    if (private) safe(fd, 1);
    if (!private) {
      struct stat st;
      if (fstat(fd, &st)) fail("cannot inspect ancestor");
      if ((st.st_uid != 0 && st.st_uid != geteuid()) ||
          ((st.st_mode & 0022) && !(st.st_uid == 0 && (st.st_mode & S_ISVTX)))) {
        errno = EPERM;
        fail("unsafe ancestor owner or permissions");
      }
    }
    unchanged();
  }
  return parents[count - 1];
}

static int existing(int parent, const char *leaf) {
  int fd = openat(parent, leaf, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
  if (fd < 0 && errno == ENOENT) return 0;
  if (fd < 0) fail("cannot preserve destination (symlinks are refused)");
  safe(fd, 0);
  close(fd);
  return 1;
}

int main(int argc, char **argv) {
  if (argc != 4 || argv[1][0] != '/' || argv[2][0] != '/' || argv[3][0] == '/') {
    errno = EINVAL;
    fail("expected HOME, absolute Positronic root, relative destination (or - for directory)");
  }
  umask(077);
  parents[count++] = open("/", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
  char *home = strdup(argv[1]);
  int homefd = descend(home, 0);
  safe(homefd, 1);
  /* Walk the override independently from /, retaining every ancestor fd. */
  for (int i = count - 1; i > 0; i--) close(parents[i]);
  count = 1;
  char *root = strdup(argv[2]);
  descend(root, 0);
  safe(parents[count - 1], 1);
  char *target = strdup(argv[3]);
  if (!strcmp(target, "-")) return 0;
  char *slash = strrchr(target, '/');
  const char *leaf = slash ? slash + 1 : target;
  if (!*leaf || !strcmp(leaf, ".") || !strcmp(leaf, "..")) {
    errno = EINVAL;
    fail("invalid leaf");
  }
  if (slash) {
    *slash = 0;
    descend(target, 1);
  }
  int parent = parents[count - 1];
  if (existing(parent, leaf)) { unchanged(); puts("skipped"); return 0; }
  unsigned char random[16];
  if (getrandom(random, sizeof(random), 0) != sizeof(random)) fail("entropy unavailable");
  char temporary[64] = ".positronic-seed-";
  for (int i = 0; i < 16; i++) sprintf(temporary + 17 + i * 2, "%02x", random[i]);
  int fd = openat(parent, temporary, O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
  if (fd < 0) fail("cannot create private temporary file");
  EVP_MD_CTX *input_hash = EVP_MD_CTX_new();
  EVP_MD_CTX *file_hash = EVP_MD_CTX_new();
  if (!input_hash || !file_hash || EVP_DigestInit_ex(input_hash, EVP_sha256(), NULL) != 1 ||
      EVP_DigestInit_ex(file_hash, EVP_sha256(), NULL) != 1) goto cleanup;
  char buffer[16384];
  ssize_t size;
  while ((size = read(STDIN_FILENO, buffer, sizeof(buffer))) > 0) {
    if (EVP_DigestUpdate(input_hash, buffer, size) != 1) goto cleanup;
    ssize_t offset = 0;
    while (offset < size) {
      ssize_t written = write(fd, buffer + offset, size - offset);
      if (written < 0) goto cleanup;
      offset += written;
    }
  }
  if (size < 0 || fsync(fd)) goto cleanup;
  if (lseek(fd, 0, SEEK_SET) < 0) goto cleanup;
  while ((size = read(fd, buffer, sizeof(buffer))) > 0) {
    if (EVP_DigestUpdate(file_hash, buffer, size) != 1) goto cleanup;
  }
  unsigned char expected[EVP_MAX_MD_SIZE], actual[EVP_MAX_MD_SIZE];
  unsigned int expected_size, actual_size;
  if (size < 0 || EVP_DigestFinal_ex(input_hash, expected, &expected_size) != 1 ||
      EVP_DigestFinal_ex(file_hash, actual, &actual_size) != 1 ||
      expected_size != actual_size || memcmp(expected, actual, expected_size)) {
    errno = EIO;
    goto cleanup;
  }
  EVP_MD_CTX_free(input_hash);
  EVP_MD_CTX_free(file_hash);
  input_hash = file_hash = NULL;
  unchanged();
  if (linkat(parent, temporary, parent, leaf, 0)) {
    if (errno != EEXIST) goto cleanup;
    existing(parent, leaf);
    puts("skipped");
  } else puts("created");
  close(fd);
  if (unlinkat(parent, temporary, 0) || fsync(parent)) fail("cannot sync publication");
  unchanged();
  return 0;
cleanup:
  {
    int error = errno;
    EVP_MD_CTX_free(input_hash);
    EVP_MD_CTX_free(file_hash);
    close(fd);
    unlinkat(parent, temporary, 0);
    errno = error;
    fail("incomplete seed");
  }
}
