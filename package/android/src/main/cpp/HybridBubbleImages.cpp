#include "HybridBubbleImages.hpp"

namespace margelo::nitro::nitromapcluster {

namespace jni = facebook::jni;

HybridBubbleImages::HybridBubbleImages()
    : HybridObject(TAG), _class(jni::make_global(jni::findClassLocal("com/margelo/nitro/nitromapcluster/BubbleImages"))),
      _getUri(_class->getStaticMethod<GetUri>("getUri")) {}

std::optional<std::string> HybridBubbleImages::getUri(const BubbleImage& bubble) {
  const auto label = jni::make_jstring(bubble.label);
  const auto fontFamily = bubble.fontFamily.has_value() ? jni::make_jstring(*bubble.fontFamily) : nullptr;
  const auto uri = _getUri(
    _class, label.get(), bubble.imageSize, bubble.haloSize, bubble.ringSize, bubble.innerSize, bubble.color, bubble.textColor,
    fontFamily.get(), bubble.fontSize, bubble.maxTextScale, bubble.letterSpacing, bubble.haloOpacity
  );
  return uri ? std::make_optional(uri->toStdString()) : std::nullopt;
}

} // namespace margelo::nitro::nitromapcluster
