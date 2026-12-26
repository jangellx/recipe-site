-- For a photo you've cropped: a larger one it was cut from, in base64, so the crop can be widened later. `crop` is
-- its edges in that, as JSON: [top, left, bottom, right] in thousandths. Both are empty for a photo that wasn't cropped.
ALTER TABLE uploads ADD COLUMN whole TEXT;
ALTER TABLE uploads ADD COLUMN crop TEXT;
