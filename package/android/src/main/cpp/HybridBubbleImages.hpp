#pragma once

#include "HybridBubbleImagesSpec.hpp"

#include <fbjni/fbjni.h>
#include <optional>
#include <string>

namespace margelo::nitro::nitromapcluster {

/** Hands bubbles to `BubbleImages.kt`, which draws them. */
class HybridBubbleImages : public HybridBubbleImagesSpec {
public:
  /** @throws When the Kotlin class is missing; the bubbles are drawn with views then. */
  HybridBubbleImages();
  std::optional<std::string> getUri(const BubbleImage& bubble) override;

private:
  using Double = jdouble;
  using String = jstring;
  using GetUri = String(String, Double, Double, Double, Double, Double, Double, String, Double, Double, Double, Double);

  facebook::jni::global_ref<jclass> _class;
  facebook::jni::JStaticMethod<GetUri> _getUri;
};

} // namespace margelo::nitro::nitromapcluster
