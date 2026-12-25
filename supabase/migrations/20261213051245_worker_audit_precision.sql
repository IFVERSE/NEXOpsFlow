-- Preserve the exact double-precision timestamps used to verify the Python audit chain.
alter role nexops_worker set extra_float_digits = 3;
